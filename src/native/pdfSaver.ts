import { Capacitor, registerPlugin } from '@capacitor/core';

export interface PickPdfDestinationResult {
  status: 'selected' | 'canceled';
  saved?: boolean;
  uri?: string;
  displayName?: string;
}

export interface CommitPdfWriteResult {
  saved: boolean;
  status: 'saved';
  uri: string;
  bytesWritten: number;
  verifiedSize?: number;
  displayName?: string;
}

export interface QrezaPdfSaverPlugin {
  pickPdfDestination(options: { filename: string }): Promise<PickPdfDestinationResult>;
  beginPdfWrite(options: { uri: string; totalBytes: number }): Promise<{ sessionId: string }>;
  writePdfChunk(options: { sessionId: string; data: string }): Promise<{ bytesWritten: number }>;
  commitPdfWrite(options: { sessionId: string }): Promise<CommitPdfWriteResult>;
  abortPdfWrite(options: { sessionId?: string; uri?: string }): Promise<{
    aborted: boolean;
    deletedPartial: boolean;
  }>;
}

export const QrezaPdfSaver = registerPlugin<QrezaPdfSaverPlugin>('QrezaPdfSaver');

export function isNativeAndroidPdfSaverAvailable(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}
