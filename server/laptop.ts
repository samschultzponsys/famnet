import fs from 'node:fs';

/** What a parent can switch on for each laptop. */
export interface DeviceOptions { startup: boolean; fullscreen: boolean; locked: boolean }
export const cleanOptions = (o: Partial<DeviceOptions>): DeviceOptions => ({ startup: !!o.startup, fullscreen: !!o.fullscreen || !!o.locked, locked: !!o.locked });

export interface AppFile { sha256: string; size: number }
/** The laptop packages released with this server, with checksums. Written by the release workflow, so a laptop never has to ask GitHub what is new. */
export const APP_FILES: Record<string, AppFile> | null = (() => { try { return JSON.parse(fs.readFileSync(new URL('../app-files.json', import.meta.url), 'utf8')); } catch { return null; } })();
export const releaseUrl = (repo: string, version: string, name: string) => `https://github.com/${repo}/releases/download/v${version}/${name}`;
