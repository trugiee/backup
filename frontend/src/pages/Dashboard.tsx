import { useState, useEffect, useRef, useCallback } from 'react';
import type { Achievement, Artwork, Notification, SoldArtwork, User } from '../types';
import {
  fetchArtworks,
  fetchMySoldArtworks,
  fetchMyConversations,
  fetchInbox,
  fetchMyArtworks,
  fetchMyAchievements,
  fetchExhibitorStats,
  fetchNotifications,
  refreshSession,
} from '../api';
import type { ConversationThread, ExhibitorStats, InboxThread } from '../api';
import { useToast } from '../components/Toast';
import Sidebar from '../components/Sidebar';
import BottomNav from '../components/BottomNav';
import type { BottomNavMenuItem } from '../components/BottomNav';
import { navIcons } from '../components/navIcons';
import SettingsModal from '../components/SettingsModal';
import GalleryTab from '../components/dashboard/GalleryTab';
import MyWorksTab from '../components/dashboard/MyWorksTab';
import MessagesTab from '../components/dashboard/MessagesTab';
import StatsTab from '../components/dashboard/StatsTab';
import ProfileTab from '../components/dashboard/ProfileTab';
import NotificationsTab from '../components/dashboard/NotificationsTab';
import UpgradeDialog from '../components/dashboard/UpgradeDialog';
import { connectSocket } from '../lib/socket';
import AppUpdateNotice from '../components/AppUpdateNotice';

interface DashboardProps {
  token: string;
  user: User;
  setUser: (u: User) => void;
  onLogout: () => void;
  /** Saves a new session, used when the admin approves an exhibitor request. */
  onSessionRefresh: (token: string, user: User) => void;
}

type Tab = 'browse' | 'works' | 'messages' | 'stats' | 'profile' | 'notifications';

const tabIcons = {
  gallery: 'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6',
  works: 'M4 6h16M4 12h16M4 18h16',
  messages: 'M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z',
  stats: 'M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z',
};

function readIdsFor(userId: string): string[] {
  try {
    const stored = localStorage.getItem(`notifRead_${userId}`);
    return stored ? JSON.parse(stored) : [];
  } catch {
    return [];
  }
}

/**
 * The dashboard for collectors and exhibitors. Everyone gets the gallery, messages
 * and their profile; once the admin approves someone as an exhibitor, My Works and
 * Stats are added to the same dashboard.
 */
export default function Dashboard({ token, user, setUser, onLogout, onSessionRefresh }: DashboardProps) {
  const isExhibitor = user.role === 'exhibitor';
  // Exhibitors who started as collectors keep that account for buying and for messaging artists.
  const canBuy = user.role === 'collector' || !!user.isDualRole;
  const { toast } = useToast();

  const [tab, setTab] = useState<Tab>('browse');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showDashboardMenu, setShowDashboardMenu] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showUpgrade, setShowUpgrade] = useState(false);
  const [viewingProfilePic, setViewingProfilePic] = useState(false);
  const dashboardLabelRef = useRef<HTMLDivElement>(null);
  const mobileNavRef = useRef<HTMLDivElement>(null);

  const [galleryLoading, setGalleryLoading] = useState(false);
  const [artworks, setArtworks] = useState<Artwork[]>([]);
  const [collected, setCollected] = useState<SoldArtwork[]>([]);

  const [worksLoading, setWorksLoading] = useState(isExhibitor);
  const [myArtworks, setMyArtworks] = useState<Artwork[]>([]);
  const [achievements, setAchievements] = useState<Achievement[]>([]);
  const [stats, setStats] = useState<ExhibitorStats | null>(null);

  const [conversations, setConversations] = useState<ConversationThread[]>([]);
  const [inbox, setInbox] = useState<InboxThread[]>([]);

  const [notifications, setNotifications] = useState<Notification[]>([]);
  // Unread chat messages, from the conversation lists.
  const unreadMessages =
    conversations.reduce((n, t) => n + (t.unread ?? 0), 0) + inbox.reduce((n, t) => n + (t.unread ?? 0), 0);
  const [unreadNotifs, setUnreadNotifs] = useState<string[]>([]);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (mobileNavRef.current && !mobileNavRef.current.contains(e.target as Node)) setMobileMenuOpen(false);
      if (dashboardLabelRef.current && !dashboardLabelRef.current.contains(e.target as Node)) setShowDashboardMenu(false);
    };
    if (mobileMenuOpen || showDashboardMenu) {
      document.addEventListener('mousedown', handleClick);
      return () => document.removeEventListener('mousedown', handleClick);
    }
  }, [mobileMenuOpen, showDashboardMenu]);

  const loadGallery = useCallback(async () => {
    setGalleryLoading(true);
    const [artworkResult, collectedResult] = await Promise.allSettled([
      fetchArtworks(token),
      canBuy ? fetchMySoldArtworks(token) : Promise.resolve([] as SoldArtwork[]),
    ]);
    if (artworkResult.status === 'fulfilled') setArtworks(Array.isArray(artworkResult.value) ? artworkResult.value : []);
    if (collectedResult.status === 'fulfilled') setCollected(Array.isArray(collectedResult.value) ? collectedResult.value : []);
    setGalleryLoading(false);
  }, [token, canBuy]);

  const loadExhibitorData = useCallback(async () => {
    if (!isExhibitor) return;
    setWorksLoading(true);
    try {
      const [aData, achData, sData] = await Promise.all([
        fetchMyArtworks(token),
        fetchMyAchievements(token),
        fetchExhibitorStats(token).catch(() => null),
      ]);
      setMyArtworks(Array.isArray(aData) ? aData : []);
      setAchievements(Array.isArray(achData) ? achData : []);
      setStats(sData);
    } catch {
      setMyArtworks([]);
      setAchievements([]);
    } finally {
      setWorksLoading(false);
    }
  }, [token, isExhibitor]);

  const loadMessages = useCallback(async () => {
    const [conv, inb] = await Promise.all([
      canBuy ? fetchMyConversations(token).catch(() => null) : Promise.resolve([]),
      isExhibitor ? fetchInbox(token).catch(() => null) : Promise.resolve([]),
    ]);
    if (conv) setConversations(conv);
    if (inb) setInbox(inb);
  }, [token, canBuy, isExhibitor]);

  useEffect(() => { loadGallery(); }, [loadGallery]);
  useEffect(() => { loadExhibitorData(); }, [loadExhibitorData]);

  useEffect(() => {
    loadMessages();
    // The server puts this socket in the user's own rooms, and for an exhibitor
    // who started as a collector, in that collector account's room too.
    const socket = connectSocket(token);
    socket.on('newMessage', () => { loadMessages(); });
    // Pick up messages that arrived while the connection was down.
    socket.io.on('reconnect', () => { loadMessages(); });
    return () => { socket.disconnect(); };
  }, [token, loadMessages]);

  useEffect(() => {
    const roles = isExhibitor ? (user.isDualRole ? ['exhibitor', 'collector'] : ['exhibitor']) : ['collector'];
    Promise.allSettled(roles.map((role) => fetchNotifications(token, role))).then((results) => {
      const seen = new Set<string>();
      const list = results
        .flatMap((r) => (r.status === 'fulfilled' && Array.isArray(r.value) ? r.value : []))
        .filter((n) => (seen.has(n.id) ? false : (seen.add(n.id), true)))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      setNotifications(list);
      const readIds = readIdsFor(user.id);
      setUnreadNotifs(list.filter((n) => !readIds.includes(n.id)).map((n) => n.id));
    });
  }, [token, isExhibitor, user.isDualRole, user.id]);

  // While a collector waits for approval, check each time the app is opened or comes
  // back to the front. Once approved, switch to the exhibitor session without signing out.
  const isPending = user.role === 'collector' && !!user.isPendingExhibitor;
  const latest = useRef({ onSessionRefresh, toast });
  useEffect(() => {
    latest.current = { onSessionRefresh, toast };
  });
  useEffect(() => {
    if (!isPending) return;
    let cancelled = false;
    const check = () => {
      if (document.visibilityState !== 'visible') return;
      refreshSession(token)
        .then(({ token: newToken, user: newUser }) => {
          if (cancelled) return;
          if (newUser.role === 'exhibitor') {
            latest.current.onSessionRefresh(newToken, newUser);
            latest.current.toast("You're now an exhibitor: My Works and Stats were added.", 'success');
          } else if (!newUser.isPendingExhibitor) {
            // The request was declined; the collector may ask again.
            latest.current.onSessionRefresh(newToken, newUser);
          }
        })
        .catch(() => {});
    };
    check();
    document.addEventListener('visibilitychange', check);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', check);
    };
  }, [isPending, token]);

  const markNotifRead = (id: string) => {
    const updated = unreadNotifs.filter((n) => n !== id);
    setUnreadNotifs(updated);
    localStorage.setItem(`notifRead_${user.id}`, JSON.stringify(
      notifications.filter((n) => !updated.includes(n.id)).map((n) => n.id)
    ));
  };

  const requestUpgrade = () => {
    if (user.isPendingExhibitor) toast('Your exhibitor request is pending admin approval.', 'info');
    else setShowUpgrade(true);
  };

  const changeTab = (id: string) => {
    if (id === 'messages') loadMessages();
    setTab(id as Tab);
  };

  const sidebarTabs = [
    { id: 'browse', label: 'Gallery', icon: tabIcons.gallery },
    ...(isExhibitor ? [{ id: 'works', label: 'My Works', icon: tabIcons.works }] : []),
    { id: 'messages', label: 'Messages', icon: tabIcons.messages },
    ...(isExhibitor ? [{ id: 'stats', label: 'Statistics', icon: tabIcons.stats }] : []),
    { id: 'profile', label: 'Profile', icon: navIcons.profile },
  ];
  // Phones: Profile lives in the account menu, so the bar keeps at most four tabs.
  const bottomTabs = sidebarTabs
    .filter((t) => t.id !== 'profile')
    .map((t) => (t.id === 'stats' ? { ...t, label: 'Stats' } : t));

  const menuItems: BottomNavMenuItem[] = [
    { label: 'Profile', icon: navIcons.profile, onClick: () => setTab('profile') },
    ...(isExhibitor ? [] : [{ label: 'Upgrade Account', icon: navIcons.upgrade, tone: 'accent' as const, onClick: requestUpgrade }]),
    { label: 'Logout', icon: navIcons.logout, tone: 'danger', onClick: onLogout },
  ];

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 pb-20 sm:pb-0 sm:flex">
      <Sidebar
        tabs={sidebarTabs}
        activeTab={tab}
        onTabChange={changeTab}
        user={user}
        onLogout={onLogout}
        unreadCount={unreadMessages}
      />

      <div className="flex-1 min-w-0">
      <AppUpdateNotice />
      {tab !== 'browse' && (
      <div className="px-1 pt-4 sm:pt-6 pb-0 flex items-center justify-between w-full">
        <div ref={dashboardLabelRef} className="relative">
          <button
            onClick={() => setShowDashboardMenu(!showDashboardMenu)}
            className="inline-flex items-center gap-2 px-3 py-1.5 bg-zinc-900 text-white text-xs font-bold rounded-full uppercase tracking-wider hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
              {isExhibitor ? (
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
              )}
            </svg>
            {isExhibitor ? 'Exhibitor Dashboard' : 'Collector Dashboard'}
            <svg className={`w-3 h-3 transition-transform duration-200 ${showDashboardMenu ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
            </svg>
          </button>
          {showDashboardMenu && (
            <div className="absolute top-full mt-1.5 left-0 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-2xl shadow-xl py-2 w-48 overflow-hidden animate-in fade-in slide-in-from-top-1 duration-150 z-50">
              <div className="px-3 pb-2 mb-1 border-b border-zinc-100 dark:border-zinc-800">
                <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 leading-tight">{user.name || 'User'}</p>
                <p className="text-[10px] text-zinc-400 dark:text-zinc-500 mt-0.5 break-all">{user.email}</p>
                <span className="inline-block mt-1.5 text-[9px] font-bold text-zinc-500 dark:text-zinc-400 bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 rounded uppercase tracking-wider">{user.role}</span>
              </div>
              <button
                onClick={() => { setTab('profile'); setShowDashboardMenu(false); }}
                className="flex items-center gap-2.5 w-full px-3 py-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="1.5">
                  <path strokeLinecap="round" strokeLinejoin="round" d={navIcons.profile} />
                </svg>
                Profile
              </button>
              {!isExhibitor && (
                <button
                  onClick={() => { requestUpgrade(); setShowDashboardMenu(false); }}
                  className="flex items-center gap-2.5 w-full px-3 py-2 text-xs font-semibold text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/30 transition-colors"
                >
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d={navIcons.upgrade} />
                  </svg>
                  Upgrade Account
                </button>
              )}
              <div className="mt-1 pt-1 border-t border-zinc-100 dark:border-zinc-800 mx-1">
                <button
                  onClick={() => { onLogout(); setShowDashboardMenu(false); }}
                  className="flex items-center gap-2.5 w-full px-3 py-2 text-xs font-semibold text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors rounded-lg"
                >
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d={navIcons.logout} />
                  </svg>
                  Logout
                </button>
              </div>
            </div>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowSettings(true)}
            className="w-9 h-9 flex items-center justify-center rounded-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 hover:border-zinc-300 dark:hover:border-zinc-600 hover:shadow-sm dark:shadow-zinc-900/30 transition-all"
          >
            <svg className="w-4 h-4 text-zinc-600 dark:text-zinc-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d={navIcons.settings} />
            </svg>
          </button>
          <button
            onClick={() => { setTab('notifications'); setMobileMenuOpen(false); }}
            className="relative w-9 h-9 flex items-center justify-center rounded-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 hover:border-zinc-300 dark:hover:border-zinc-600 hover:shadow-sm dark:shadow-zinc-900/30 transition-all"
          >
            <svg className="w-4 h-4 text-zinc-600 dark:text-zinc-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75v-.7V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0" />
            </svg>
            {unreadNotifs.length > 0 && (
              <span className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-red-500 text-white text-[8px] font-bold rounded-full flex items-center justify-center ring-2 ring-white">
                {unreadNotifs.length > 9 ? '9+' : unreadNotifs.length}
              </span>
            )}
          </button>
        </div>
      </div>
      )}

      {tab === 'browse' && (
        <GalleryTab artworks={artworks} loading={galleryLoading} token={token} user={user} />
      )}

      {tab === 'works' && isExhibitor && (
        <MyWorksTab token={token} user={user} artworks={myArtworks} loading={worksLoading} onChanged={loadExhibitorData} />
      )}

      {tab === 'stats' && isExhibitor && (
        <StatsTab stats={stats} artworks={myArtworks} achievements={achievements} />
      )}

      {tab === 'messages' && (
        <MessagesTab token={token} user={user} conversations={conversations} inbox={inbox} showTags={isExhibitor} onRead={loadMessages} />
      )}

      {tab === 'profile' && (
        <ProfileTab
          token={token}
          user={user}
          setUser={setUser}
          isExhibitor={isExhibitor}
          canBuy={canBuy}
          collected={collected}
          galleryCount={artworks.length}
          myArtworks={myArtworks}
          achievements={achievements}
          onExhibitorDataChanged={loadExhibitorData}
          onRequestUpgrade={requestUpgrade}
          onViewProfilePic={() => setViewingProfilePic(true)}
        />
      )}

      {tab === 'notifications' && (
        <NotificationsTab notifications={notifications} unreadIds={unreadNotifs} onMarkRead={markNotifRead} />
      )}

      {viewingProfilePic && user.profilePicture && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 p-4 backdrop-blur-sm"
          onClick={() => setViewingProfilePic(false)}
        >
          <button
            className="absolute top-6 right-6 text-white/50 hover:text-white transition-colors"
            onClick={() => setViewingProfilePic(false)}
          >
            <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"></path></svg>
          </button>
          <img
            src={user.profilePicture}
            alt="Profile Full"
            className="max-w-full max-h-[90vh] object-contain rounded-lg shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {showSettings && (
        <SettingsModal user={user} token={token} setUser={setUser} onClose={() => setShowSettings(false)} />
      )}

      {showUpgrade && (
        <UpgradeDialog token={token} user={user} onClose={() => setShowUpgrade(false)} onRequested={setUser} />
      )}

      <BottomNav
        tabs={bottomTabs}
        activeTab={tab}
        onTabChange={changeTab}
        user={user}
        hasUnread={unreadMessages > 0}
        menuOpen={mobileMenuOpen}
        onMenuOpenChange={setMobileMenuOpen}
        navRef={mobileNavRef}
        menuItems={menuItems}
      />
      </div>
    </div>
  );
}
