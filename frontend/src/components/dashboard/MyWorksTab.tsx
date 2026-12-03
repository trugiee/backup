import { useState } from 'react';
import type { Artwork, User } from '../../types';
import { deleteArtwork, updateArtwork } from '../../api';
import { useConfirm } from '../ConfirmDialog';
import ArtworkCard from '../ArtworkCard';
import ArtworkModal from '../ArtworkModal';
import AddArtworkForm from '../AddArtworkForm';
import EditArtworkForm from '../EditArtworkForm';
import FilterBar from '../FilterBar';
import { TrashIcon, EditIcon } from '../Icons';

interface MyWorksTabProps {
  token: string;
  user: User;
  artworks: Artwork[];
  loading: boolean;
  /** Reload the exhibitor's artworks after a change. */
  onChanged: () => void;
}

/** An exhibitor's own artworks: add (with the listing fee), edit, delete, mark sold. */
export default function MyWorksTab({ token, user, artworks, loading, onChanged }: MyWorksTabProps) {
  const { confirm } = useConfirm();
  const [filterType, setFilterType] = useState<string>('all');
  const [showForm, setShowForm] = useState(false);
  const [editArtwork, setEditArtwork] = useState<Artwork | null>(null);
  const [selectedArtwork, setSelectedArtwork] = useState<Artwork | null>(null);

  const types = [...new Set(artworks.map(a => a.type))];
  const filteredArtworks = artworks.filter(a => a.status === 'Available' && (filterType === 'all' || a.type === filterType));

  const handleDeleteArtwork = async (id: string) => {
    const ok = await confirm('Delete this artwork?');
    if (!ok) return;
    try {
      await deleteArtwork(token, id);
      onChanged();
    } catch {
      // ignored: failure here is non-critical
    }
  };

  const handleMarkAsSold = async (id: string) => {
    const ok = await confirm('Mark this artwork as sold?');
    if (!ok) return;
    try {
      await updateArtwork(token, id, { status: 'Sold' });
      onChanged();
    } catch {
      // ignored: failure here is non-critical
    }
  };

  return (
    <>
      <div className="w-full px-1 pt-6 sm:pt-8 pb-2 sm:pb-4 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight mb-1 sm:mb-2">Works</h1>
        </div>
        <button
          onClick={() => setShowForm(true)}
          className="bg-black text-white font-semibold px-3 py-1.5 rounded-lg hover:bg-zinc-800 transition-all text-xs shrink-0 mt-1"
        >
          + Add Artwork
        </button>
      </div>
      <div className="w-full px-1 pb-2 sm:pb-4">
        <FilterBar
          items={[
            { value: 'all', label: 'All', count: artworks.length },
            ...types.map(t => ({ value: t, label: t.replace('_', ' '), count: artworks.filter(a => a.type === t).length }))
          ]}
          selected={filterType}
          onChange={setFilterType}
        />
      </div>

      <div className="w-full px-1 pb-24 sm:pb-12">
        {loading ? (
          <div className="flex items-center justify-center py-16 sm:py-32">
            <div className="w-10 h-10 border-4 border-black border-t-transparent rounded-full animate-spin" />
          </div>
        ) : filteredArtworks.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 sm:py-32 text-zinc-500 dark:text-zinc-400">
            <div className="w-16 h-16 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center mb-4">
              <svg className="w-8 h-8 text-zinc-300 dark:text-zinc-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
            </div>
            <p className="text-xl font-semibold mb-1 text-zinc-800 dark:text-zinc-200">
              No artworks yet
            </p>
            <p className="text-sm">Click "Add Artwork" to showcase your work.</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3 sm:gap-4">
            {filteredArtworks.map(a => (
              <div key={a.id} className="group relative">
                <ArtworkCard artwork={a} onClick={() => setSelectedArtwork(a)} />
                {/* Only the owner can edit; contributors just see the artwork. */}
                {a.exhibitor?.id === user.id && (
                <div className="flex gap-2 mt-1.5">
                  {a.status !== 'Sold' && a.status !== 'Deleted' && (
                    <button
                      onClick={() => handleMarkAsSold(a.id)}
                      className="w-6 h-6 flex items-center justify-center rounded-md bg-emerald-100 dark:bg-emerald-900/50 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-200 dark:hover:bg-emerald-900 transition-colors"
                      title="Mark as sold"
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2.5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                    </button>
                  )}
                  <button
                    onClick={() => setEditArtwork(a)}
                    className="text-zinc-500 dark:text-zinc-400 hover:text-zinc-900"
                  >
                    <EditIcon className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => handleDeleteArtwork(a.id)}
                    className="text-red-400 hover:text-red-600"
                  >
                    <TrashIcon className="w-3.5 h-3.5" />
                  </button>
                </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {selectedArtwork && (
        <ArtworkModal
          artwork={selectedArtwork}
          onClose={() => setSelectedArtwork(null)}
        />
      )}

      {showForm && (
        <AddArtworkForm
          token={token}
          onClose={() => setShowForm(false)}
          onCreated={onChanged}
        />
      )}

      {editArtwork && (
        <EditArtworkForm
          artwork={editArtwork}
          token={token}
          onClose={() => setEditArtwork(null)}
          onUpdated={onChanged}
        />
      )}
    </>
  );
}
