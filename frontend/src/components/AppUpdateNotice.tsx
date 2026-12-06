import { useEffect, useState } from 'react';
import { dismissNativeUpdate, findNativeUpdate, type NativeUpdate } from '../lib/nativeUpdate';
import UpdateBanner from './UpdateBanner';

/** Shown inside the Android app when a newer APK than the installed one exists. */
export default function AppUpdateNotice() {
  const [update, setUpdate] = useState<NativeUpdate | null>(null);

  useEffect(() => {
    let cancelled = false;
    findNativeUpdate().then((found) => {
      if (!cancelled) setUpdate(found);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!update) return null;
  return (
    <UpdateBanner
      versionName={update.versionName}
      apkUrl={update.apkUrl}
      onDismiss={() => {
        dismissNativeUpdate(update.versionName);
        setUpdate(null);
      }}
    />
  );
}
