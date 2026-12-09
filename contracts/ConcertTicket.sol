// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/utils/Pausable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title BlockTicket (Stage C)
 * @dev Decentralized, Anti-Scalping Concert Ticketing Smart Contract
 * Stage C additions:
 * - OpenZeppelin AccessControl (DEFAULT_ADMIN_ROLE, ORGANIZER_ROLE)
 * - OpenZeppelin Pausable (Emergency stop by Admin)
 * - Blacklist mechanism to block malicious addresses/scalpers
 * - Global max resale cap bound set by Admin
 * - Strict Separation of Concerns: Admin CANNOT touch escrow funds, change prices,
 *   cancel events, or block refunds.
 */
contract ConcertTicket is AccessControl, Pausable, ReentrancyGuard {
    bytes32 public constant ORGANIZER_ROLE = keccak256("ORGANIZER_ROLE");

    uint256 public constant ORGANIZER_ROYALTY_PERCENT = 5; // 5% royalty to organizer
    uint256 public globalMaxResaleMarkupPercent = 50; // Admin sets global upper limit (e.g. max 50%)

    enum EventStatus { Active, Completed, Cancelled }

    struct CreateEventArgs {
        string name;
        string venue;
        string imageURI;
        uint256 eventTimestamp;
        uint256 ticketPrice;
        uint256 totalCapacity;
        uint256 maxPerWallet;
        uint256 maxResaleMarkupPercent;
    }

    struct ConcertEvent {
        uint256 id;
        address payable organizer;
        string name;
        string venue;
        string imageURI;
        uint256 eventTimestamp;
        uint256 ticketPrice; // in wei
        uint256 totalCapacity;
        uint256 ticketsSold;
        uint256 maxPerWallet;
        uint256 maxResaleMarkupPercent;
        EventStatus status;
        uint256 escrowBalance;
        bool escrowWithdrawn;
    }

    struct Ticket {
        uint256 ticketId;
        uint256 eventId;
        uint256 seatNumber;
        string tier;
        bool isRedeemed;
    }

    struct ResaleListing {
        uint256 ticketId;
        address payable seller;
        uint256 price;
        bool isListed;
    }

    uint256 private _eventIdCounter;
    uint256 private _ticketIdCounter;

    // Mappings
    mapping(uint256 => ConcertEvent) public events;
    mapping(uint256 => Ticket) public tickets;
    mapping(uint256 => address) public ticketOwners;
    mapping(address => uint256) public userBalances;
    mapping(uint256 => mapping(address => uint256)) public ticketsBoughtPerEvent;
    mapping(uint256 => ResaleListing) public resaleListings;
    mapping(uint256 => mapping(address => bool)) public eventScanners;
    mapping(uint256 => bool) public ticketRefunded;
    mapping(address => bool) public blacklisted;

    // Events
    event EventCreated(
        uint256 indexed eventId,
        string name,
        address indexed organizer,
        uint256 ticketPrice,
        uint256 totalCapacity,
        uint256 maxResaleMarkupPercent
    );
    event EventCompleted(uint256 indexed eventId);
    event EventCancelled(uint256 indexed eventId);
    event EscrowWithdrawn(uint256 indexed eventId, address indexed organizer, uint256 amount);
    event RefundClaimed(uint256 indexed eventId, uint256 indexed ticketId, address indexed claimant, uint256 amount);
    event TicketMinted(uint256 indexed ticketId, uint256 indexed eventId, address indexed buyer, uint256 seatNumber, string tier);
    event TicketListedForResale(uint256 indexed ticketId, address indexed seller, uint256 price);
    event TicketResaleCancelled(uint256 indexed ticketId, address indexed seller);
    event TicketPurchasedOnResale(uint256 indexed ticketId, address indexed previousOwner, address indexed newOwner, uint256 price);
    event TicketRedeemed(uint256 indexed ticketId, uint256 indexed eventId, address indexed attendee);
    event ScannerAuthorized(uint256 indexed eventId, address indexed scanner, bool authorized);
    event Transfer(address indexed from, address indexed to, uint256 indexed tokenId);
    event BlacklistUpdated(address indexed wallet, bool blacklisted);
    event GlobalMaxMarkupUpdated(uint256 newLimit);

    // Modifiers
    modifier notBlacklisted(address _account) {
        require(!blacklisted[_account], "Address is blacklisted");
        _;
    }

    modifier onlyEventOrganizer(uint256 _eventId) {
        require(events[_eventId].organizer == msg.sender, "Only event organizer can execute");
        _;
    }

    modifier onlyTicketOwner(uint256 _ticketId) {
        require(ticketOwners[_ticketId] == msg.sender, "Not ticket owner");
        _;
    }

    constructor() {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
    }

    // --- Admin Functions ---

    function approveOrganizer(address _organizer) external onlyRole(DEFAULT_ADMIN_ROLE) {
        grantRole(ORGANIZER_ROLE, _organizer);
    }

    function revokeOrganizer(address _organizer) external onlyRole(DEFAULT_ADMIN_ROLE) {
        revokeRole(ORGANIZER_ROLE, _organizer);
    }

    function pause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _unpause();
    }

    function setBlacklist(address _account, bool _blacklisted) external onlyRole(DEFAULT_ADMIN_ROLE) {
        blacklisted[_account] = _blacklisted;
        emit BlacklistUpdated(_account, _blacklisted);
    }

    function setGlobalMaxResaleMarkup(uint256 _newLimit) external onlyRole(DEFAULT_ADMIN_ROLE) {
        require(_newLimit <= 200, "Limit cannot exceed 200%");
        globalMaxResaleMarkupPercent = _newLimit;
        emit GlobalMaxMarkupUpdated(_newLimit);
    }

    // --- Event Management (Approved Organizers Only) ---

    function createEvent(
        CreateEventArgs calldata args
    ) external onlyRole(ORGANIZER_ROLE) notBlacklisted(msg.sender) whenNotPaused returns (uint256) {
        require(args.eventTimestamp > block.timestamp, "Event date must be in future");
        require(args.totalCapacity > 0, "Capacity must be > 0");
        require(args.maxPerWallet > 0, "Max per wallet must be > 0");
        require(
            args.maxResaleMarkupPercent <= globalMaxResaleMarkupPercent,
            "Markup exceeds global ceiling"
        );

        _eventIdCounter++;
        uint256 newEventId = _eventIdCounter;

        ConcertEvent storage newEvent = events[newEventId];
        newEvent.id = newEventId;
        newEvent.organizer = payable(msg.sender);
        newEvent.name = args.name;
        newEvent.venue = args.venue;
        newEvent.imageURI = args.imageURI;
        newEvent.eventTimestamp = args.eventTimestamp;
        newEvent.ticketPrice = args.ticketPrice;
        newEvent.totalCapacity = args.totalCapacity;
        newEvent.ticketsSold = 0;
        newEvent.maxPerWallet = args.maxPerWallet;
        newEvent.maxResaleMarkupPercent = args.maxResaleMarkupPercent;
        newEvent.status = EventStatus.Active;
        newEvent.escrowBalance = 0;
        newEvent.escrowWithdrawn = false;

        eventScanners[newEventId][msg.sender] = true;

        emit EventCreated(
            newEventId,
            args.name,
            msg.sender,
            args.ticketPrice,
            args.totalCapacity,
            args.maxResaleMarkupPercent
        );
        return newEventId;
    }

    function setScannerAuthorization(
        uint256 _eventId,
        address _scanner,
        bool _authorized
    ) external onlyEventOrganizer(_eventId) notBlacklisted(msg.sender) {
        eventScanners[_eventId][_scanner] = _authorized;
        emit ScannerAuthorized(_eventId, _scanner, _authorized);
    }

    // --- Escrow & Cancellation (Organizer Only) ---

    function completeEvent(uint256 _eventId) external onlyEventOrganizer(_eventId) notBlacklisted(msg.sender) {
        ConcertEvent storage concert = events[_eventId];
        require(concert.status == EventStatus.Active, "Event is not active");
        concert.status = EventStatus.Completed;
        emit EventCompleted(_eventId);
    }

    function withdrawEscrow(uint256 _eventId) external onlyEventOrganizer(_eventId) notBlacklisted(msg.sender) nonReentrant {
        ConcertEvent storage concert = events[_eventId];
        require(concert.status == EventStatus.Completed, "Event not completed yet");
        require(!concert.escrowWithdrawn, "Escrow already withdrawn");
        require(concert.escrowBalance > 0, "No funds to withdraw");

        concert.escrowWithdrawn = true;
        uint256 amount = concert.escrowBalance;
        concert.escrowBalance = 0;

        concert.organizer.transfer(amount);
        emit EscrowWithdrawn(_eventId, concert.organizer, amount);
    }

    function cancelEvent(uint256 _eventId) external onlyEventOrganizer(_eventId) notBlacklisted(msg.sender) {
        ConcertEvent storage concert = events[_eventId];
        require(concert.status == EventStatus.Active, "Event is not active");

        concert.status = EventStatus.Cancelled;
        emit EventCancelled(_eventId);
    }

    function claimRefund(uint256 _ticketId) external nonReentrant onlyTicketOwner(_ticketId) notBlacklisted(msg.sender) {
        Ticket storage ticket = tickets[_ticketId];
        ConcertEvent storage concert = events[ticket.eventId];

        require(concert.status == EventStatus.Cancelled, "Event is not cancelled");
        require(!ticketRefunded[_ticketId], "Refund already claimed");
        require(concert.escrowBalance >= concert.ticketPrice, "Insufficient escrow funds");

        ticketRefunded[_ticketId] = true;
        concert.escrowBalance -= concert.ticketPrice;

        if (resaleListings[_ticketId].isListed) {
            delete resaleListings[_ticketId];
        }

        address payable recipient = payable(msg.sender);
        recipient.transfer(concert.ticketPrice);

        emit RefundClaimed(ticket.eventId, _ticketId, msg.sender, concert.ticketPrice);
    }

    // --- Primary Ticket Purchase (Minting) ---

    function purchaseTicket(
        uint256 _eventId,
        string calldata _tier
    ) external payable whenNotPaused notBlacklisted(msg.sender) returns (uint256) {
        ConcertEvent storage concert = events[_eventId];
        require(concert.status == EventStatus.Active, "Event is not active");
        require(block.timestamp < concert.eventTimestamp, "Concert has already taken place");
        require(concert.ticketsSold < concert.totalCapacity, "Sold out");
        require(msg.value == concert.ticketPrice, "Incorrect ETH payment amount");
        require(ticketsBoughtPerEvent[_eventId][msg.sender] < concert.maxPerWallet, "Exceeds max tickets per wallet");

        concert.ticketsSold++;
        ticketsBoughtPerEvent[_eventId][msg.sender]++;
        concert.escrowBalance += msg.value;

        _ticketIdCounter++;
        uint256 newTicketId = _ticketIdCounter;

        tickets[newTicketId] = Ticket({
            ticketId: newTicketId,
            eventId: _eventId,
            seatNumber: concert.ticketsSold,
            tier: _tier,
            isRedeemed: false
        });

        ticketOwners[newTicketId] = msg.sender;
        userBalances[msg.sender]++;

        emit Transfer(address(0), msg.sender, newTicketId);
        emit TicketMinted(newTicketId, _eventId, msg.sender, concert.ticketsSold, _tier);

        return newTicketId;
    }

    // --- Secondary Marketplace ---

    function listTicketForResale(
        uint256 _ticketId,
        uint256 _resalePrice
    ) external onlyTicketOwner(_ticketId) whenNotPaused notBlacklisted(msg.sender) {
        Ticket storage ticket = tickets[_ticketId];
        require(!ticket.isRedeemed, "Redeemed ticket cannot be listed");

        ConcertEvent storage concert = events[ticket.eventId];
        require(concert.status == EventStatus.Active, "Event cancelled or ended");
        require(block.timestamp < concert.eventTimestamp, "Event has already started");

        uint256 maxAllowedPrice = (concert.ticketPrice * (100 + concert.maxResaleMarkupPercent)) / 100;
        require(_resalePrice <= maxAllowedPrice, "Anti-scalping: Price exceeds allowed cap");
        require(_resalePrice > 0, "Price must be > 0");

        resaleListings[_ticketId] = ResaleListing({
            ticketId: _ticketId,
            seller: payable(msg.sender),
            price: _resalePrice,
            isListed: true
        });

        emit TicketListedForResale(_ticketId, msg.sender, _resalePrice);
    }

    function cancelResaleListing(
        uint256 _ticketId
    ) external onlyTicketOwner(_ticketId) notBlacklisted(msg.sender) {
        require(resaleListings[_ticketId].isListed, "Ticket is not listed");
        delete resaleListings[_ticketId];
        emit TicketResaleCancelled(_ticketId, msg.sender);
    }

    function buyResaleTicket(
        uint256 _ticketId
    ) external payable whenNotPaused notBlacklisted(msg.sender) nonReentrant {
        ResaleListing storage listing = resaleListings[_ticketId];
        require(listing.isListed, "Ticket is not for sale");
        require(msg.value == listing.price, "Exact price required");
        require(msg.sender != listing.seller, "Cannot buy your own ticket");

        Ticket storage ticket = tickets[_ticketId];
        require(!ticket.isRedeemed, "Ticket has already been redeemed");

        address payable seller = listing.seller;
        uint256 salePrice = listing.price;
        ConcertEvent storage concert = events[ticket.eventId];

        delete resaleListings[_ticketId];

        uint256 royalty = (salePrice * ORGANIZER_ROYALTY_PERCENT) / 100;
        uint256 sellerProceeds = salePrice - royalty;

        concert.organizer.transfer(royalty);
        seller.transfer(sellerProceeds);

        ticketOwners[_ticketId] = msg.sender;
        userBalances[seller]--;
        userBalances[msg.sender]++;

        emit Transfer(seller, msg.sender, _ticketId);
        emit TicketPurchasedOnResale(_ticketId, seller, msg.sender, salePrice);
    }

    function transferTicket(address, uint256) external pure {
        revert("Direct transfers disabled: Use marketplace or purchase");
    }

    // --- Gate Check-in & Redemption ---

    function redeemTicket(uint256 _ticketId) external notBlacklisted(msg.sender) {
        Ticket storage ticket = tickets[_ticketId];
        require(ticket.ticketId != 0, "Ticket does not exist");
        require(!ticket.isRedeemed, "Ticket has already been used");

        ConcertEvent storage concert = events[ticket.eventId];
        require(
            msg.sender == concert.organizer || eventScanners[ticket.eventId][msg.sender],
            "Unauthorized: Not an event scanner"
        );

        ticket.isRedeemed = true;

        if (resaleListings[_ticketId].isListed) {
            delete resaleListings[_ticketId];
        }

        emit TicketRedeemed(_ticketId, ticket.eventId, ticketOwners[_ticketId]);
    }

    // --- View Functions ---

    function fetchEvent(uint256 _eventId) external view returns (ConcertEvent memory) {
        return events[_eventId];
    }

    function getTicket(uint256 _ticketId) external view returns (
        uint256 ticketId,
        uint256 eventId,
        uint256 seatNumber,
        string memory tier,
        bool isRedeemed,
        address currentOwner
    ) {
        Ticket memory t = tickets[_ticketId];
        return (t.ticketId, t.eventId, t.seatNumber, t.tier, t.isRedeemed, ticketOwners[_ticketId]);
    }

    function totalEvents() external view returns (uint256) {
        return _eventIdCounter;
    }

    function totalTicketsMinted() external view returns (uint256) {
        return _ticketIdCounter;
    }

    function ownerOf(uint256 _ticketId) external view returns (address) {
        address currentOwner = ticketOwners[_ticketId];
        require(currentOwner != address(0), "Nonexistent ticket");
        return currentOwner;
    }
}
