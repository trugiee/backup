import type { Artwork, User } from '../../types';
import ArtworkGallery from '../ArtworkGallery';

interface GalleryTabProps {
  artworks: Artwork[];
  loading: boolean;
  token: string;
  user: User;
}

/** Everyone's artworks, the first tab for collectors and exhibitors. */
export default function GalleryTab({ artworks, loading, token, user }: GalleryTabProps) {
  return (
    <>
      <div className="relative overflow-hidden bg-zinc-950 text-white">
        <div
          className="absolute inset-0 opacity-20"
          style={{ backgroundImage: 'radial-gradient(ellipse at 70% 50%, #3f3f46 0%, transparent 70%), radial-gradient(ellipse at 20% 80%, #27272a 0%, transparent 60%)' }}
        />
        <img src="/logo-white.png" alt="" aria-hidden="true" className="absolute right-0 top-1/2 -translate-y-1/2 w-72 sm:w-96 md:w-[28rem] lg:w-[36rem] opacity-[0.04] pointer-events-none select-none object-contain" />
        <div className="relative px-1 py-6 sm:py-10">
          <p className="text-zinc-400 text-[9px] sm:text-xs font-semibold tracking-widest uppercase mb-1 sm:mb-2">
            The Gallery
          </p>
          <h1 className="text-xl sm:text-3xl font-black tracking-[5px] leading-none mb-2 sm:mb-3 font-display">
            Discover{' '}
            Exquisite
            <br />
            Works of Art
          </h1>
        </div>
      </div>
      <ArtworkGallery artworks={artworks} loading={loading} token={token} user={user} dashboard />
    </>
  );
}
