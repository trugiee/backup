import { useEffect, useState } from 'react';
import type { Message, User } from '../../types';
import { replyMessage, uploadChatMedia, markConversationRead } from '../../api';
import type { ChatMedia, ConversationThread, InboxThread } from '../../api';
import ChatDrawer from '../ChatDrawer';
import ChatThreadView from '../ChatThreadView';
import CollectorProfileModal from '../CollectorProfileModal';

interface MessagesTabProps {
  token: string;
  user: User;
  /** Chats with artists, where this user is the buyer. */
  conversations: ConversationThread[];
  /** Chats from buyers about this user's own artworks (exhibitors only). */
  inbox: InboxThread[];
  /** Mark each chat Artist or Buyer. Only exhibitors can have both kinds. */
  showTags: boolean;
  /** Called after unread messages were marked read, so the lists can reload. */
  onRead?: () => void;
}

type OpenChat =
  | { kind: 'artist'; thread: ConversationThread }
  | { kind: 'buyer'; collector: InboxThread['collector'] };

interface ChatRow {
  key: string;
  kind: 'artist' | 'buyer';
  name: string;
  avatar?: string | null;
  last?: Message;
  open: OpenChat;
  unread: number;
}

const timeOf = (m?: Message) => (m ? new Date(m.createdAt).getTime() : 0);

/** Every conversation in one list, newest first. */
/** What to show in the list for a message that may be only a photo or video. */
const previewOf = (m?: Message) =>
  m?.content || (m?.mediaType === 'video' ? 'Video' : m?.mediaType === 'image' ? 'Photo' : '');

export default function MessagesTab({ token, user, conversations, inbox, showTags, onRead }: MessagesTabProps) {
  const [openChat, setOpenChat] = useState<OpenChat | null>(null);
  // Replies sent from here, shown until the reloaded inbox includes them.
  const [sentReplies, setSentReplies] = useState<Message[]>([]);
  const [viewingCollector, setViewingCollector] = useState<InboxThread['collector'] | null>(null);

  // While a buyer's chat is open, mark their new messages as read.
  const openBuyerId = openChat?.kind === 'buyer' ? openChat.collector.id : null;
  const buyerHasUnread =
    !!openBuyerId &&
    !!inbox.find((t) => t.collector.id === openBuyerId)?.messages.some((m) => m.senderRole === 'collector' && !m.readAt);
  useEffect(() => {
    if (!openBuyerId || !buyerHasUnread) return;
    markConversationRead(token, { collectorId: openBuyerId })
      .then(() => onRead?.())
      .catch(() => {});
  }, [openBuyerId, buyerHasUnread, token, onRead]);

  if (openChat?.kind === 'artist') {
    const { exhibitor } = openChat.thread;
    return (
      <div className="w-full px-1 py-6">
        <ChatDrawer
          token={token}
          user={user}
          exhibitorId={exhibitor.id}
          exhibitorName={exhibitor.name}
          exhibitorAvatar={exhibitor.profilePicture}
          onClose={() => setOpenChat(null)}
          onRead={onRead}
        />
      </div>
    );
  }

  if (openChat?.kind === 'buyer') {
    const { collector } = openChat;
    const fromInbox = inbox.find((t) => t.collector.id === collector.id)?.messages ?? [];
    const pending = sentReplies.filter((m) => m.collectorId === collector.id && !fromInbox.some((x) => x.id === m.id));
    const messages = [...fromInbox, ...pending].sort((a, b) => timeOf(a) - timeOf(b));

    const handleReply = async (content: string, media?: ChatMedia) => {
      const msg = await replyMessage(token, {
        collectorId: collector.id,
        content,
        mediaUrl: media?.url,
        mediaType: media?.type,
      });
      setSentReplies((prev) => [...prev, msg]);
    };

    return (
      <div className="w-full px-1 py-6 sm:py-8">
        <div className="bg-white dark:bg-zinc-900 border border-zinc-100 dark:border-zinc-800 rounded-2xl overflow-hidden flex flex-col h-[calc(100vh-180px)] sm:h-[70vh]">
          <div className="flex items-center gap-3 px-5 py-4 border-b border-zinc-100 dark:border-zinc-800 shrink-0">
            <button
              onClick={() => setOpenChat(null)}
              className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-400 dark:text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" />
              </svg>
            </button>

            <div
              className="w-9 h-9 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden flex items-center justify-center text-zinc-700 dark:text-zinc-300 text-sm font-bold shrink-0 cursor-pointer hover:opacity-80 transition-opacity"
              onClick={() => setViewingCollector(collector)}
              title="View Profile"
            >
              {collector.profilePicture ? (
                <img src={collector.profilePicture} alt={collector.name} className="w-full h-full object-cover" />
              ) : (
                <img src="/spiral.webp" alt="" className="w-full h-full object-cover" />
              )}
            </div>

            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">{collector.name}</p>
              <p className="text-[10px] text-zinc-400 dark:text-zinc-500">Buyer</p>
            </div>
          </div>

          <ChatThreadView
            messages={messages}
            currentRole="exhibitor"
            onSendMessage={handleReply}
            onUploadMedia={(file) => uploadChatMedia(token, file)}
            placeholder="Reply…"
            emptyStateHeader="No messages yet"
          />
        </div>

        {viewingCollector && (
          <CollectorProfileModal
            collector={viewingCollector}
            onClose={() => setViewingCollector(null)}
          />
        )}
      </div>
    );
  }

  const rows: ChatRow[] = [
    ...conversations.map((t): ChatRow => ({
      key: `artist-${t.exhibitor.id}`,
      kind: 'artist',
      name: t.exhibitor.name,
      avatar: t.exhibitor.profilePicture,
      last: t.lastMessage,
      open: { kind: 'artist', thread: t },
      unread: t.unread ?? 0,
    })),
    ...inbox.map((t): ChatRow => ({
      key: `buyer-${t.collector.id}`,
      kind: 'buyer',
      name: t.collector.name,
      avatar: t.collector.profilePicture,
      last: t.lastMessage,
      open: { kind: 'buyer', collector: t.collector },
      unread: t.unread ?? 0,
    })),
  ].sort((a, b) => timeOf(b.last) - timeOf(a.last));

  if (rows.length === 0) {
    return (
      <div className="w-full px-1 py-6">
        <div className="flex flex-col items-center justify-center py-28 text-center gap-3">
          <div className="w-14 h-14 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center">
            <svg className="w-6 h-6 text-zinc-400 dark:text-zinc-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5"
                d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
            </svg>
          </div>
          <p className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">No messages yet</p>
          <p className="text-xs text-zinc-400 dark:text-zinc-500 max-w-[260px]">
            {showTags
              ? 'Collectors who message you about your artworks, and artists you message, will appear here.'
              : <>Browse the gallery, click an artwork and tap <strong>Talk to Exhibitor</strong> to start a conversation.</>}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full px-1 py-6">
      <div className="space-y-2">
        <h2 className="text-xs font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-widest mb-4">Your Conversations</h2>
        {rows.map((row) => (
          <button
            key={row.key}
            onClick={() => { setSentReplies([]); setOpenChat(row.open); }}
            className="w-full flex items-center gap-4 p-4 bg-white dark:bg-zinc-900 border border-zinc-100 dark:border-zinc-800 rounded-2xl hover:border-zinc-200 dark:hover:border-zinc-700 hover:shadow-sm dark:shadow-zinc-900/30 transition-all text-left"
          >
            <div className="w-10 h-10 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-700 dark:text-zinc-300 text-sm font-bold shrink-0 overflow-hidden">
              {row.avatar ? (
                <img src={row.avatar} alt="" className="w-full h-full object-cover" />
              ) : (
                <img src="/spiral.webp" alt="" className="w-full h-full object-cover" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <p className={`text-sm text-zinc-900 dark:text-zinc-100 truncate ${row.unread > 0 ? 'font-bold' : 'font-semibold'}`}>{row.name}</p>
                {showTags && (
                  <span
                    className={`shrink-0 text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded ${
                      row.kind === 'buyer'
                        ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                        : 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400'
                    }`}
                  >
                    {row.kind === 'buyer' ? 'Buyer' : 'Artist'}
                  </span>
                )}
              </div>
              <p className={`text-[11px] truncate mt-0.5 ${row.unread > 0 ? 'text-zinc-800 dark:text-zinc-200 font-medium' : 'text-zinc-500 dark:text-zinc-400'}`}>{previewOf(row.last)}</p>
            </div>
            {row.unread > 0 && (
              <span className="shrink-0 min-w-5 h-5 px-1.5 rounded-full bg-blue-500 text-white text-[10px] font-bold flex items-center justify-center">
                {row.unread > 99 ? '99+' : row.unread}
              </span>
            )}
            <svg className="w-4 h-4 text-zinc-300 dark:text-zinc-600 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
            </svg>
          </button>
        ))}
      </div>
    </div>
  );
}
