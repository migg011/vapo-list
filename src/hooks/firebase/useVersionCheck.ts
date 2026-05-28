import { useEffect, useState } from 'react';
import { versionCheckService } from '@/services/versionCheck.service';
import { CURRENT_VERSION } from '@/generated/buildInfo';

export function useVersionCheck() {
  const [newVersion, setNewVersion] = useState<string | null>(null);

  useEffect(() => {
    versionCheckService.init(CURRENT_VERSION);

    const unsubscribe = versionCheckService.subscribe((v) => {
      setNewVersion(v);
    });

    return () => {
      unsubscribe();
    };
  }, []);

  return { newVersion };
}
