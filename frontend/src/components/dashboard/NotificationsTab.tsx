import type { Notification } from '../../types';

interface NotificationsTabProps {
  notifications: Notification[];
  unreadIds: string[];
  onMarkRead: (id: string) => void;
}

/** The notifications list. Clicking a notification marks it read. */
export default function NotificationsTab({ notifications, unreadIds, onMarkRead }: NotificationsTabProps) {
  return (
    <div className="w-full px-1 py-8 sm:py-12">
      {notifications.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 sm:py-32 text-zinc-400 dark:text-zinc-500">
          <svg className="w-16 h-16 mb-4 opacity-30" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="1.5">
            <path strokeLinecap="round" strokeLinejoin="round" d="M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75v-.7V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0" />
          </svg>
          <p className="text-lg font-semibold text-zinc-700 dark:text-zinc-300">No notifications</p>
          <p className="text-sm mt-1">You're all caught up!</p>
        </div>
      ) : (
        <div className="space-y-3">
          {notifications.map(n => {
            const isUnread = unreadIds.includes(n.id);
            return (
              <div
                key={n.id}
                onClick={() => onMarkRead(n.id)}
                className={`flex items-start gap-4 p-5 rounded-2xl border transition-all duration-200 hover:shadow-md cursor-pointer ${ isUnread ? 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700 shadow-sm dark:shadow-zinc-900/30' : 'bg-white dark:bg-zinc-900 border-zinc-100 dark:border-zinc-800 opacity-70' }`}
              >
                <div className={`mt-0.5 w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${ isUnread ? 'bg-zinc-900' : 'bg-zinc-100 dark:bg-zinc-800' }`}>
                  <svg className={`w-5 h-5 ${isUnread ? 'text-white' : 'text-zinc-400 dark:text-zinc-500'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.563.563 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z" />
                  </svg>
                </div>
                <div className="flex-1 min-w-0">
                  <p className={`text-sm leading-relaxed ${isUnread ? 'text-zinc-800 dark:text-zinc-200 font-medium' : 'text-zinc-500 dark:text-zinc-500'}`}>
                    <strong>{n.title}</strong>: {n.message}
                  </p>
                  <p className="text-xs text-zinc-400 dark:text-zinc-500 mt-1.5">
                    {new Date(n.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>
                {isUnread && (
                  <div className="w-2.5 h-2.5 rounded-full bg-blue-500 mt-2 shrink-0 animate-pulse" />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
