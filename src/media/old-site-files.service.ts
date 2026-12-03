import { Injectable } from '@nestjs/common';
import type { Editor } from '../content/content.service.js';
import { ContentService } from '../content/content.service.js';
import { mediaUrl } from './media-file.js';
import { MAX_MEDIA_BYTES, MediaService } from './media.service.js';
import { MediaRepository } from './media.repository.js';

const OLD_FILE = /https?:\/\/(?:www\.)?talasey\.co\.uk\/wp-content\/uploads\/[^"\s\\)<>]+/g;
const FETCH_TIMEOUT_MS = 30_000;

export interface OldSiteProgress {
  moved: number;
  entriesChanged: number;
  failed: { url: string; problem: string }[];
  left: number;
}

const fileNameOf = (url: string) => {
  const last = new URL(url).pathname.split('/').pop() ?? '';
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
};

// Copies the photos and PDFs the content still loads from talasey.co.uk into the media library,
// then points the content at the copies. The current site is only read, never changed.
@Injectable()
export class OldSiteFilesService {
  // Files that could not be copied are left alone until the server restarts or a retry is asked for.
  private readonly failures = new Map<string, string>();

  constructor(
    private readonly media: MediaService,
    private readonly files: MediaRepository,
    private readonly content: ContentService,
  ) {}

  async waiting(retry = false): Promise<string[]> {
    const found = new Set<string>();
    for (const document of await this.content.list()) {
      for (const data of [document.draft, document.published]) {
        if (data) for (const match of JSON.stringify(data).matchAll(OLD_FILE)) found.add(match[0]);
      }
    }
    return [...found].filter((url) => retry || !this.failures.has(url)).sort();
  }

  failed() {
    return [...this.failures].map(([url, problem]) => ({ url, problem }));
  }

  async move(limit: number, editor: Editor, retry = false): Promise<OldSiteProgress> {
    if (retry) this.failures.clear();
    const waiting = await this.waiting();
    const swaps = new Map<string, string>();
    for (const url of waiting.slice(0, limit)) {
      const outcome = await this.copy(url, editor);
      if (typeof outcome === 'string') this.failures.set(url, outcome);
      else swaps.set(url, mediaUrl(outcome));
    }
    const entriesChanged = swaps.size > 0 ? await this.content.replaceText(swaps, editor) : 0;
    return {
      moved: swaps.size,
      entriesChanged,
      failed: this.failed(),
      left: (await this.waiting()).length,
    };
  }

  private async copy(url: string, editor: Editor) {
    const existing = await this.files.findBySource(url);
    if (existing) return existing;
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
      if (!response.ok) return `the current site answered ${response.status}`;
      const size = Number(response.headers.get('content-length') ?? 0);
      if (size > MAX_MEDIA_BYTES) return 'bigger than 25 MB';
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length > MAX_MEDIA_BYTES) return 'bigger than 25 MB';
      const added = await this.media.add(bytes, fileNameOf(url), editor, { sourceUrl: url });
      return added.status === 'saved' ? added.file : 'not a photo or a PDF';
    } catch {
      return 'could not be downloaded';
    }
  }
}
