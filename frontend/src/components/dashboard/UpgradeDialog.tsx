import { useState } from 'react';
import type { User } from '../../types';
import { upgradeToExhibitor } from '../../api';
import { useToast } from '../Toast';

interface UpgradeDialogProps {
  token: string;
  user: User;
  onClose: () => void;
  /** Called with the updated user once the request is sent. */
  onRequested: (user: User) => void;
}

/** Asks a collector whether they want to become an exhibitor, then sends the request to the admin. */
export default function UpgradeDialog({ token, user, onClose, onRequested }: UpgradeDialogProps) {
  const [showForm, setShowForm] = useState(false);
  const [phone, setPhone] = useState(user.phone || '');
  const [address, setAddress] = useState(user.address || '');
  const [sending, setSending] = useState(false);
  const { toast } = useToast();

  const submit = async () => {
    setSending(true);
    try {
      const { user: updatedUser } = await upgradeToExhibitor(token, { phone, address });
      onRequested(updatedUser);
      toast('Your request to become an exhibitor has been submitted for admin approval.', 'success');
      onClose();
    } catch (err) {
      console.error('Upgrade failed', err);
      toast('Upgrade failed. Please try again.', 'error');
      setSending(false);
    }
  };

  if (!showForm) {
    return (
      <div className="fixed inset-0 z-[200] flex items-center justify-center bg-zinc-950/60 backdrop-blur-sm p-4">
        <div className="bg-white dark:bg-zinc-900 rounded-3xl p-8 max-w-sm w-full shadow-2xl text-center border border-zinc-100 dark:border-zinc-800 animate-in fade-in zoom-in-95 duration-200">
          <div className="w-16 h-16 bg-zinc-100 dark:bg-zinc-800 rounded-full flex items-center justify-center mx-auto mb-6">
            <svg className="w-8 h-8 text-zinc-900 dark:text-zinc-100" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 10V3L4 14h7v7l9-11h-7z"></path></svg>
          </div>
          <h2 className="text-2xl font-black text-zinc-900 dark:text-zinc-100 mb-2 tracking-tight">Upgrade Account</h2>
          <p className="text-zinc-500 dark:text-zinc-400 mb-8 font-medium">Do you want to be an exhibitor?</p>
          <div className="flex items-center gap-3 w-full">
            <button
              onClick={onClose}
              className="flex-1 px-4 py-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 font-bold hover:bg-zinc-200 transition-colors"
            >
              No
            </button>
            <button
              onClick={() => setShowForm(true)}
              className="flex-1 px-4 py-3 rounded-xl bg-zinc-900 text-white font-bold hover:bg-black shadow-lg shadow-zinc-900/20 transition-all"
            >
              Yes
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-zinc-950/60 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-zinc-900 rounded-3xl p-8 max-w-sm w-full shadow-2xl border border-zinc-100 dark:border-zinc-800 animate-in fade-in zoom-in-95 duration-200">
        <h2 className="text-2xl font-black text-zinc-900 dark:text-zinc-100 mb-2 tracking-tight">Complete Upgrade</h2>
        <p className="text-zinc-500 dark:text-zinc-400 mb-6 font-medium text-sm">Please provide any missing details to become an exhibitor.</p>

        <div className="space-y-4 mb-8">
          <div>
            <label className="block text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-1">Phone (Optional)</label>
            <input
              type="text"
              value={phone}
              onChange={e => setPhone(e.target.value)}
              className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 rounded-lg p-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-500 focus:ring-1 focus:ring-zinc-500 transition-all"
              placeholder="Your phone number"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-1">Address (Optional)</label>
            <textarea
              value={address}
              onChange={e => setAddress(e.target.value)}
              className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 rounded-lg p-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-500 focus:ring-1 focus:ring-zinc-500 transition-all resize-none"
              placeholder="Your address"
              rows={2}
            />
          </div>
        </div>

        <div className="flex items-center gap-3 w-full">
          <button
            onClick={onClose}
            disabled={sending}
            className="flex-1 px-4 py-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 font-bold hover:bg-zinc-200 transition-colors disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            onClick={submit}
            disabled={sending}
            className="flex-1 px-4 py-3 rounded-xl bg-zinc-900 text-white font-bold hover:bg-black shadow-lg shadow-zinc-900/20 transition-all disabled:opacity-50"
          >
            {sending ? 'Upgrading...' : 'Confirm'}
          </button>
        </div>
      </div>
    </div>
  );
}
