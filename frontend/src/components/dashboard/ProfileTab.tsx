import { useState } from 'react';
import type { Achievement, Artwork, SoldArtwork, User } from '../../types';
import { deleteAchievement, updateCollector, updateExhibitor, uploadImage } from '../../api';
import { useToast } from '../Toast';
import { useConfirm } from '../ConfirmDialog';
import ExhibitorProfileView from '../ExhibitorProfileView';
import AchievementForm from '../AchievementForm';

interface ProfileTabProps {
  token: string;
  user: User;
  setUser: (u: User) => void;
  isExhibitor: boolean;
  /** Has a collector account, so has bought artworks to show. */
  canBuy: boolean;
  collected: SoldArtwork[];
  /** Artworks on sale in the gallery, shown on a collector's profile. */
  galleryCount: number;
  myArtworks: Artwork[];
  achievements: Achievement[];
  /** Reload the exhibitor's artworks and achievements after a change. */
  onExhibitorDataChanged: () => void;
  onRequestUpgrade: () => void;
  onViewProfilePic: () => void;
}

/** The artworks this user has bought. */
function CollectedGrid({ collected }: { collected: SoldArtwork[] }) {
  return (
    <div className="grid grid-cols-3 gap-1 sm:gap-2">
      {collected.map((sa) => (
        <div key={sa.id} className="aspect-square bg-zinc-100 dark:bg-zinc-800 rounded-md overflow-hidden">
          {sa.artwork.imageUrl ? (
            <img src={sa.artwork.imageUrl} alt={sa.artwork.title || ''} className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-zinc-300 dark:text-zinc-600 text-xs">{sa.artwork.title?.charAt(0) || '?'}</div>
          )}
        </div>
      ))}
    </div>
  );
}

/**
 * The user's own profile. Exhibitors see their artist profile with achievements,
 * and below it what they have collected; collectors see their collection.
 */
export default function ProfileTab({
  token,
  user,
  setUser,
  isExhibitor,
  canBuy,
  collected,
  galleryCount,
  myArtworks,
  achievements,
  onExhibitorDataChanged,
  onRequestUpgrade,
  onViewProfilePic,
}: ProfileTabProps) {
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const [isEditingBio, setIsEditingBio] = useState(false);
  const [bioInput, setBioInput] = useState(user.bio || '');
  const [savingBio, setSavingBio] = useState(false);
  const [uploadingPic, setUploadingPic] = useState(false);
  const [showAchievementForm, setShowAchievementForm] = useState(false);

  // Exhibitors save to their exhibitor account; the server copies it to their collector account.
  const updateProfile = isExhibitor ? updateExhibitor : updateCollector;

  const handleProfilePicUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPic(true);
    try {
      const { imageUrl } = await uploadImage(token, file);
      await updateProfile(token, user.id, { profilePicture: imageUrl });
      setUser({ ...user, profilePicture: imageUrl });
    } catch (err) {
      console.error('Failed to upload profile picture', err);
      toast('Failed to upload profile picture', 'error');
    } finally {
      setUploadingPic(false);
    }
  };

  const saveBio = async () => {
    setSavingBio(true);
    try {
      await updateProfile(token, user.id, { bio: bioInput });
      setUser({ ...user, bio: bioInput });
      setIsEditingBio(false);
    } catch (err) {
      console.error('Failed to update bio', err);
      toast('Failed to update bio', 'error');
    } finally {
      setSavingBio(false);
    }
  };

  const handleDeleteAchievement = async (id: string) => {
    const ok = await confirm('Delete this achievement?');
    if (!ok) return;
    try {
      await deleteAchievement(token, id);
      onExhibitorDataChanged();
    } catch {
      // ignored: failure here is non-critical
    }
  };

  if (isExhibitor) {
    return (
      <>
        <ExhibitorProfileView
          initialData={{
            exhibitor: {
              name: user.name || '',
              email: user.email,
              bio: user.bio,
              profilePicture: user.profilePicture,
              role: user.role,
            },
            artworks: myArtworks,
            achievements,
          }}
          isOwner
          dashboard
          onViewProfilePic={onViewProfilePic}
          onUpdateProfilePic={handleProfilePicUpload}
          isUploadingPic={uploadingPic}
          isEditingBio={isEditingBio}
          bioInput={bioInput}
          onBioInputChange={setBioInput}
          onStartEditBio={() => { setBioInput(user.bio || ''); setIsEditingBio(true); }}
          onSaveBio={saveBio}
          onCancelBio={() => setIsEditingBio(false)}
          savingBio={savingBio}
          onAddAchievement={() => setShowAchievementForm(true)}
          onDeleteAchievement={handleDeleteAchievement}
        />

        {canBuy && collected.length > 0 && (
          <div className="w-full px-1 pb-24 sm:pb-12">
            <h2 className="text-xs font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-widest mb-3">
              Collected ({collected.length})
            </h2>
            <CollectedGrid collected={collected} />
          </div>
        )}

        {showAchievementForm && (
          <AchievementForm
            token={token}
            onClose={() => setShowAchievementForm(false)}
            onCreated={onExhibitorDataChanged}
          />
        )}
      </>
    );
  }

  return (
    <div className="w-full px-1 py-4 sm:py-10">
      <div className="flex flex-col items-center gap-4 sm:gap-8 mb-6">
        <div className="relative group shrink-0">
          <div
            className={`w-20 sm:w-24 h-20 sm:h-24 rounded-full bg-zinc-200 dark:bg-zinc-700 flex items-center justify-center text-zinc-500 dark:text-zinc-400 text-2xl sm:text-3xl font-bold overflow-hidden ${user.profilePicture ? 'cursor-pointer hover:opacity-90 transition-opacity' : ''}`}
            onClick={() => user.profilePicture && onViewProfilePic()}
          >
            {user.profilePicture ? (
              <img src={user.profilePicture} alt="Profile" className="w-full h-full object-cover" />
            ) : (
              <img src="/spiral.webp" alt="" className="w-full h-full object-cover" />
            )}
          </div>
          <label className="absolute -bottom-1 -right-1 w-7 h-7 bg-zinc-900 rounded-full border-2 border-white flex items-center justify-center cursor-pointer hover:bg-zinc-700 transition-colors shadow-sm">
            <svg className="w-3.5 h-3.5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"></path><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z"></path></svg>
            <input type="file" accept="image/*" className="hidden" onChange={handleProfilePicUpload} disabled={uploadingPic} />
          </label>
          {uploadingPic && (
            <div className="absolute inset-0 bg-black/40 flex items-center justify-center rounded-full z-10">
              <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            </div>
          )}
        </div>

        <div className="flex-1 min-w-0 w-full text-center">
          <h1 className="text-xl sm:text-2xl font-bold text-zinc-900 dark:text-zinc-100">{user.name || 'Collector'}</h1>
          <div className="flex items-center justify-center gap-2 mt-0.5 flex-wrap">
            <p className="text-sm text-zinc-500 dark:text-zinc-400">{user.email}</p>
            <span className="text-[10px] font-semibold text-zinc-400 dark:text-zinc-500 bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 rounded-full uppercase tracking-wider">{user.role}</span>
          </div>

          <div className="flex items-center justify-center gap-8 sm:gap-8 my-4 sm:my-5">
            <div className="text-center">
              <p className="text-lg font-bold text-zinc-900 dark:text-zinc-100">{collected.length}</p>
              <p className="text-[10px] font-semibold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">Collected</p>
            </div>
            <div className="text-center">
              <p className="text-lg font-bold text-zinc-900 dark:text-zinc-100">{galleryCount}</p>
              <p className="text-[10px] font-semibold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">Available</p>
            </div>
          </div>

          {isEditingBio ? (
            <div className="max-w-md mx-auto">
              <textarea
                value={bioInput}
                onChange={(e) => setBioInput(e.target.value)}
                placeholder="Share your passion for art..."
                className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 rounded-xl p-3 text-sm text-zinc-800 dark:text-zinc-100 focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-500 resize-none min-h-[80px]"
              />
              <div className="flex items-center gap-3 justify-end mt-2">
                <button onClick={() => setIsEditingBio(false)} className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 px-3 py-1.5" disabled={savingBio}>Cancel</button>
                <button onClick={saveBio} className="text-xs font-bold bg-zinc-900 text-white px-4 py-1.5 rounded-lg hover:bg-zinc-800 disabled:opacity-50" disabled={savingBio}>
                  {savingBio ? 'Saving...' : 'Save'}
                </button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-zinc-600 dark:text-zinc-400 max-w-md mx-auto leading-relaxed">
              {user.bio || <span className="text-zinc-400 dark:text-zinc-500 italic">No bio yet.</span>}
              <button onClick={() => { setBioInput(user.bio || ''); setIsEditingBio(true); }} className="ml-2 text-xs font-semibold text-zinc-500 dark:text-zinc-400 hover:text-zinc-900">Edit</button>
            </p>
          )}

          <div className="flex items-center justify-center gap-3 mt-4">
            <button onClick={onRequestUpgrade} className="text-xs font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 px-4 py-2 rounded-lg hover:bg-zinc-200 transition-colors">
              {user.isPendingExhibitor ? 'Exhibitor request pending' : 'Become an Exhibitor'}
            </button>
          </div>
        </div>
      </div>

      {collected.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <div className="w-12 h-12 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center mb-3">
            <svg className="w-6 h-6 text-zinc-300 dark:text-zinc-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" /></svg>
          </div>
          <p className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">No collection yet</p>
          <p className="text-xs text-zinc-400 dark:text-zinc-500 mt-1">Artworks you purchase will appear here.</p>
        </div>
      ) : (
        <CollectedGrid collected={collected} />
      )}
    </div>
  );
}
