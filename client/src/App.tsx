import { AnimatePresence, motion } from "framer-motion";
import {
  Archive,
  ArrowUpRight,
  Bell,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Image,
  LockKeyhole,
  Menu,
  MessageCircle,
  Mic,
  Moon,
  MoreHorizontal,
  Paperclip,
  Phone,
  Plus,
  Search,
  Send,
  Settings,
  Smile,
  Sparkles,
  Sun,
  Users,
  Video,
  X,
} from "lucide-react";
import { FormEvent, KeyboardEvent, useMemo, useState } from "react";

type Message = { id: number; text: string; time: string; mine: boolean; read?: boolean };
type Person = { name: string; initials: string; color: string; online?: boolean };
type Conversation = {
  id: number;
  person: Person;
  preview: string;
  time: string;
  unread: number;
  group?: boolean;
  pinned?: boolean;
  messages: Message[];
};

const seedConversations: Conversation[] = [
  {
    id: 1,
    person: { name: "Sofia Chen", initials: "SC", color: "peach", online: true },
    preview: "That sounds perfect! Let's do it ✨",
    time: "now",
    unread: 2,
    pinned: true,
    messages: [
      { id: 1, text: "Hey! Have you had a chance to look at the weekend plans?", time: "10:32 AM", mine: false },
      { id: 2, text: "Just did — the lakeside cabin looks incredible 🌿", time: "10:34 AM", mine: true, read: true },
      { id: 3, text: "Right? I found a little coffee place nearby too.", time: "10:36 AM", mine: false },
      { id: 4, text: "That sounds perfect! Let's do it ✨", time: "10:38 AM", mine: false },
    ],
  },
  {
    id: 2,
    person: { name: "Design Circle", initials: "DC", color: "lavender" },
    preview: "Maya: shared the latest explorations",
    time: "9:41 AM",
    unread: 0,
    group: true,
    pinned: true,
    messages: [
      { id: 1, text: "Morning everyone! I pushed the new explorations to the board.", time: "9:30 AM", mine: false },
      { id: 2, text: "The color direction is feeling really strong now.", time: "9:36 AM", mine: false },
      { id: 3, text: "Maya: shared the latest explorations", time: "9:41 AM", mine: false },
    ],
  },
  {
    id: 3,
    person: { name: "Jordan Lee", initials: "JL", color: "mint", online: true },
    preview: "Voice message · 0:18",
    time: "Yesterday",
    unread: 0,
    messages: [
      { id: 1, text: "Are we still on for that gallery visit?", time: "Yesterday", mine: false },
      { id: 2, text: "Absolutely! I've been looking forward to it.", time: "Yesterday", mine: true, read: true },
      { id: 3, text: "Voice message · 0:18", time: "Yesterday", mine: false },
    ],
  },
  {
    id: 4,
    person: { name: "Avery Morgan", initials: "AM", color: "blue" },
    preview: "You: sent the playlist 🎧",
    time: "Tue",
    unread: 0,
    messages: [
      { id: 1, text: "This playlist is exactly the vibe I needed today.", time: "Tuesday", mine: false },
      { id: 2, text: "You: sent the playlist 🎧", time: "Tuesday", mine: true, read: true },
    ],
  },
  {
    id: 5,
    person: { name: "Weekend Crew", initials: "WC", color: "gold" },
    preview: "Noah: I can bring snacks!",
    time: "Mon",
    unread: 0,
    group: true,
    messages: [
      { id: 1, text: "Sunset hike this Saturday? Weather looks lovely.", time: "Monday", mine: false },
      { id: 2, text: "Count me in. I'll bring the camera!", time: "Monday", mine: true, read: true },
      { id: 3, text: "Noah: I can bring snacks!", time: "Monday", mine: false },
    ],
  },
];

const filters = ["All", "Unread", "Groups"] as const;
type Filter = (typeof filters)[number];

function Avatar({ person, small = false }: { person: Person; small?: boolean }) {
  return (
    <div className={`avatar avatar-${person.color}${small ? " avatar-small" : ""}`} aria-label={person.name}>
      <span>{person.initials}</span>
      {person.online && <i className="online-dot" aria-label="Online" />}
    </div>
  );
}

function App() {
  const [conversations, setConversations] = useState(seedConversations);
  const [activeId, setActiveId] = useState(1);
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("All");
  const [modal, setModal] = useState<"settings" | "new-chat" | null>(null);
  const [mobileSidebar, setMobileSidebar] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [notifications, setNotifications] = useState(true);
  const [readReceipts, setReadReceipts] = useState(true);
  const [toast, setToast] = useState("");

  const active = conversations.find((conversation) => conversation.id === activeId) ?? conversations[0];
  const visibleConversations = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return conversations.filter((conversation) => {
      const matchesQuery = !normalizedQuery || conversation.person.name.toLowerCase().includes(normalizedQuery) || conversation.preview.toLowerCase().includes(normalizedQuery);
      const matchesFilter = filter === "All" || (filter === "Unread" ? conversation.unread > 0 : conversation.group);
      return matchesQuery && matchesFilter;
    });
  }, [conversations, filter, query]);

  function announce(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(""), 2500);
  }

  function selectConversation(id: number) {
    setActiveId(id);
    setMobileSidebar(false);
    setConversations((items) => items.map((item) => item.id === id ? { ...item, unread: 0 } : item));
  }

  function sendMessage(event?: FormEvent) {
    event?.preventDefault();
    const text = draft.trim();
    if (!text) return;
    const message: Message = { id: Date.now(), text, time: new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }), mine: true, read: false };
    setConversations((items) => items.map((item) => item.id === activeId ? { ...item, preview: `You: ${text}`, time: "now", messages: [...item.messages, message] } : item));
    setDraft("");
  }

  function onComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      sendMessage();
    }
  }

  function createConversation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = String(data.get("name") ?? "").trim();
    if (!name) return;
    const person: Person = { name, initials: name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase(), color: "lavender", online: true };
    const next: Conversation = { id: Date.now(), person, preview: "You're connected — say hello!", time: "now", unread: 0, messages: [{ id: Date.now(), text: "You're connected — say hello!", time: "now", mine: false }] };
    setConversations((items) => [next, ...items]);
    setActiveId(next.id);
    setModal(null);
    announce(`New chat with ${name} is ready`);
  }

  return (
    <main className={`app-shell${darkMode ? " dark-mode" : ""}`}>
      <aside className={`sidebar${mobileSidebar ? " sidebar-open" : ""}`}>
        <div className="brand-row">
          <div className="brand-mark"><MessageCircle size={21} strokeWidth={2.5} /><span className="brand-spark">✦</span></div>
          <span className="brand-name">pair<span>chat</span></span>
          <button className="icon-button sidebar-close" aria-label="Close conversations" onClick={() => setMobileSidebar(false)}><X size={19} /></button>
          <button className="icon-button brand-more" aria-label="More options" onClick={() => announce("PairChat is up to date") }><MoreHorizontal size={20} /></button>
        </div>

        <button className="profile-switcher" onClick={() => setModal("settings")}>
          <Avatar person={{ name: "You", initials: "JD", color: "indigo", online: true }} small />
          <span className="profile-copy"><strong>Jamie Davis</strong><small>Personal space</small></span>
          <ChevronDown size={16} className="muted-icon" />
        </button>

        <div className="sidebar-section-heading"><span>WORKSPACE</span></div>
        <nav className="workspace-nav" aria-label="Workspace">
          <button className="nav-item nav-active" onClick={() => { setFilter("All"); setQuery(""); }}><MessageCircle size={18} /><span>Messages</span><span className="nav-count">2</span></button>
          <button className="nav-item" onClick={() => { setFilter("Groups"); setMobileSidebar(false); }}><Users size={18} /><span>Groups</span><span className="nav-count soft-count">2</span></button>
          <button className="nav-item" onClick={() => announce("Your saved messages are all caught up")}><Archive size={18} /><span>Saved</span></button>
        </nav>

        <div className="conversation-heading">
          <div className="sidebar-section-heading"><span>YOUR CHATS</span><span className="section-total">05</span></div>
          <button className="tiny-add" aria-label="Start a new chat" onClick={() => setModal("new-chat")}><Plus size={16} /></button>
        </div>
        <label className="search-box"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search conversations" aria-label="Search conversations" />{query && <button aria-label="Clear search" onClick={() => setQuery("")}><X size={14} /></button>}</label>
        <div className="filter-tabs" role="tablist" aria-label="Filter conversations">
          {filters.map((item) => <button key={item} role="tab" aria-selected={filter === item} className={filter === item ? "filter-selected" : ""} onClick={() => setFilter(item)}>{item}</button>)}
        </div>

        <div className="conversation-list">
          {visibleConversations.length ? visibleConversations.map((conversation, index) => (
            <motion.button key={conversation.id} className={`conversation-item${activeId === conversation.id ? " conversation-active" : ""}`} onClick={() => selectConversation(conversation.id)} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: index * 0.035 }}>
              <Avatar person={conversation.person} />
              <span className="conversation-copy"><span className="conversation-topline"><strong>{conversation.person.name}</strong><time>{conversation.time}</time></span><span className="conversation-preview">{conversation.preview}</span></span>
              {conversation.unread > 0 && <span className="unread-pill">{conversation.unread}</span>}
            </motion.button>
          )) : <div className="empty-search"><Search size={19} /><span>No conversations found</span><small>Try another name or filter</small></div>}
        </div>

        <div className="sidebar-footer">
          <div className="encryption-note"><span className="lock-badge"><LockKeyhole size={14} /></span><span><strong>Private by design</strong><small>Your conversations are protected</small></span><ArrowUpRight size={14} className="encryption-arrow" /></div>
          <button className="footer-link" onClick={() => setModal("settings")}><Settings size={17} />Settings<span className="footer-shortcut">⌘ ,</span></button>
          <button className="footer-link" onClick={() => announce("Help center is coming soon")}><CircleHelp size={17} />Help & feedback</button>
        </div>
      </aside>

      {mobileSidebar && <button className="sidebar-scrim" aria-label="Close menu" onClick={() => setMobileSidebar(false)} />}

      <section className="chat-panel">
        <header className="chat-header">
          <button className="icon-button mobile-menu" aria-label="Open conversations" onClick={() => setMobileSidebar(true)}><Menu size={21} /></button>
          <Avatar person={active.person} small />
          <button className="chat-person" onClick={() => announce(`${active.person.name}${active.person.online ? " is online now" : ""}`)}><strong>{active.person.name}</strong><span>{active.person.online ? <><i className="status-dot" />Active now</> : active.group ? "Group conversation" : "Last seen recently"}</span></button>
          <div className="header-actions">
            <button className="icon-button" aria-label="Start audio call" onClick={() => announce(`Starting an audio call with ${active.person.name}…`)}><Phone size={18} /></button>
            <button className="icon-button" aria-label="Start video call" onClick={() => announce(`Starting a video call with ${active.person.name}…`)}><Video size={19} /></button>
            <span className="header-divider" />
            <button className="icon-button header-search" aria-label="Search this chat" onClick={() => { document.querySelector<HTMLInputElement>(".search-box input")?.focus(); setMobileSidebar(true); }}><Search size={18} /></button>
            <button className="icon-button" aria-label="More chat options" onClick={() => announce("Chat options are up to date")}><MoreHorizontal size={20} /></button>
          </div>
        </header>

        <div className="chat-stage" key={active.id}>
          <div className="message-history">
            <div className="day-divider"><span /> <small>TODAY</small> <span /></div>
            <motion.div className="conversation-intro" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
              <Avatar person={active.person} />
              <strong>{active.person.name}</strong>
              <span>{active.group ? "A lovely little group chat" : "This is the beginning of your conversation"}</span>
              <div className="shared-note"><LockKeyhole size={13} /> Messages are end-to-end encrypted</div>
            </motion.div>
            <AnimatePresence initial={false}>
              {active.messages.map((message, index) => (
                <motion.div key={message.id} className={`message-row${message.mine ? " message-mine" : ""}`} initial={{ opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.24, delay: Math.min(index * 0.045, 0.2) }}>
                  {!message.mine && <Avatar person={active.person} small />}
                  <div className="message-content">
                    {!message.mine && active.group && <span className="message-author">{active.person.name.split(" ")[0]}</span>}
                    <div className="message-bubble">{message.text}</div>
                    <div className="message-meta"><time>{message.time}</time>{message.mine && (message.read ? <CheckCheck size={14} className="read-check" /> : <Check size={14} />)}</div>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
          <div className="composer-wrap">
            <div className="composer-hint"><Sparkles size={13} /><span>Make someone's day with a thoughtful message</span></div>
            <form className="composer" onSubmit={sendMessage}>
              <textarea value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={onComposerKeyDown} placeholder={`Message ${active.person.name.split(" ")[0]}…`} rows={1} aria-label="Write a message" />
              <div className="composer-tools">
                <div className="composer-attachments">
                  <button type="button" className="icon-button" aria-label="Attach a file" onClick={() => announce("File attachments are not available in this preview")}><Paperclip size={18} /></button>
                  <button type="button" className="icon-button attachment-image" aria-label="Send an image" onClick={() => announce("Image sharing is not available in this preview")}><Image size={18} /></button>
                  <button type="button" className="icon-button attachment-emoji" aria-label="Add an emoji" onClick={() => setDraft((value) => `${value}${value ? " " : ""}😊`)}><Smile size={18} /></button>
                  <button type="button" className="icon-button attachment-mic" aria-label="Record a voice message" onClick={() => announce("Voice messages are not available in this preview")}><Mic size={18} /></button>
                </div>
                <span className="composer-shortcut">Press <kbd>↵</kbd> to send</span>
                <motion.button type="submit" className="send-button" aria-label="Send message" disabled={!draft.trim()} whileTap={{ scale: 0.9 }}><Send size={17} /><span>Send</span></motion.button>
              </div>
            </form>
            <div className="encryption-caption"><LockKeyhole size={11} /> Your messages are private and encrypted</div>
          </div>
        </div>
      </section>

      <aside className="right-rail">
        <div className="rail-top"><span>YOUR DAY</span><button className="icon-button" aria-label="Notifications" onClick={() => announce("You're all caught up")}><Bell size={17} /><i className="notification-dot" /></button></div>
        <div className="date-card"><div className="date-card-top"><span>THURSDAY</span><span className="date-month">NOV</span></div><div className="date-number">26</div><div className="date-caption">A good day to connect.</div><div className="date-decoration"><span /><span /><span /></div></div>
        <div className="rail-section-title"><span>QUICK CONNECTIONS</span><button onClick={() => announce("Showing all connections")} aria-label="See all connections"><ChevronRight size={16} /></button></div>
        <div className="quick-people">
          {seedConversations.filter((conversation) => conversation.person.online).map((conversation) => <button key={conversation.id} className="quick-person" onClick={() => selectConversation(conversation.id)}><Avatar person={conversation.person} small /><span>{conversation.person.name.split(" ")[0]}</span></button>)}
          <button className="quick-person add-person" onClick={() => setModal("new-chat")}><span className="add-person-circle"><Plus size={17} /></span><span>Invite</span></button>
        </div>
        <div className="rail-divider" />
        <div className="rail-section-title"><span>YOUR SPACE</span></div>
        <button className="space-card" onClick={() => setModal("settings")}><span className="space-card-icon"><Sparkles size={18} /></span><span className="space-card-copy"><strong>Make it yours</strong><small>Personalize your PairChat</small></span><ChevronRight size={16} /></button>
        <div className="rail-quote"><span className="quote-mark">“</span><p>Connection is why we're here; it is what gives purpose and meaning to our lives.</p><small>— Brené Brown</small></div>
        <div className="rail-bottom"><span className="secure-pulse" />All systems feeling good</div>
      </aside>

      <AnimatePresence>
        {modal && <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}>
          <motion.div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title" initial={{ opacity: 0, y: 16, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: 0.98 }} transition={{ type: "spring", stiffness: 360, damping: 30 }}>
            <div className="modal-heading"><span className="modal-icon">{modal === "settings" ? <Settings size={19} /> : <MessageCircle size={19} />}</span><div><h2 id="modal-title">{modal === "settings" ? "Your settings" : "Start a conversation"}<small>{modal === "settings" ? "A little space that feels like you." : "Good conversations start with hello."}</small></h2></div><button className="icon-button" onClick={() => setModal(null)} aria-label="Close dialog"><X size={19} /></button></div>
            {modal === "settings" ? <div className="settings-list">
              <div className="setting-row"><span className="setting-icon"><Bell size={17} /></span><span className="setting-copy"><strong>Notifications</strong><small>Stay in the loop with new messages</small></span><button className={`toggle${notifications ? " toggle-on" : ""}`} role="switch" aria-checked={notifications} aria-label="Toggle notifications" onClick={() => setNotifications((value) => !value)}><i /></button></div>
              <div className="setting-row"><span className="setting-icon"><CheckCheck size={17} /></span><span className="setting-copy"><strong>Read receipts</strong><small>Let people know when you've read a message</small></span><button className={`toggle${readReceipts ? " toggle-on" : ""}`} role="switch" aria-checked={readReceipts} aria-label="Toggle read receipts" onClick={() => setReadReceipts((value) => !value)}><i /></button></div>
              <div className="setting-row"><span className="setting-icon">{darkMode ? <Moon size={17} /> : <Sun size={17} />}</span><span className="setting-copy"><strong>Dark appearance</strong><small>Give your eyes a softer evening</small></span><button className={`toggle${darkMode ? " toggle-on" : ""}`} role="switch" aria-checked={darkMode} aria-label="Toggle dark appearance" onClick={() => setDarkMode((value) => !value)}><i /></button></div>
              <div className="settings-footnote"><LockKeyhole size={14} /> Your preferences are saved for this session.</div>
            </div> : <form className="new-chat-form" onSubmit={createConversation}><label htmlFor="contact-name">Who would you like to message?</label><input id="contact-name" name="name" placeholder="Enter a name" autoFocus required maxLength={60} /><div className="new-chat-note"><Users size={15} /> You can invite them to PairChat anytime.</div><button className="modal-primary" type="submit"><Plus size={17} />Create conversation</button></form>}
          </motion.div>
        </motion.div>}
      </AnimatePresence>

      <AnimatePresence>{toast && <motion.div className="toast-message" role="status" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }}><span className="toast-check"><Check size={14} /></span>{toast}</motion.div>}</AnimatePresence>
    </main>
  );
}

export default App;
