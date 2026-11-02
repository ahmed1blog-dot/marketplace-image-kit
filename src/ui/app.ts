import arMessages from '../i18n/ar.json';
import enMessages from '../i18n/en.json';
import defaultPresetsData from '../data/presets.json';
import { validateImageFiles, type FileValidationIssue } from '../core/load';
import { formatToMimeType } from '../core/encode';
import type { FitMode, OutputFormat, Preset } from '../core/types';
import { ImageWorkerPool } from '../worker/pool';

type Lang = 'ar' | 'en';
type Theme = 'light' | 'dark';

interface UploadedItem {
  id: string;
  file: File;
  originalThumbUrl?: string;
}

interface ProcessedResultItem {
  id: string;
  imageId: string;
  originalFileName: string;
  presetId: string;
  presetLabel: string;
  platform: string;
  outputFileName: string;
  fullBytes: Uint8Array;
  previewUrl: string;
  byteSize: number;
  width: number;
  height: number;
  qualityUsed: number;
  exceededMaxBytes: boolean;
}

const STORAGE_KEYS = {
  lang: 'mik_lang',
  theme: 'mik_theme',
  customPresets: 'mik_custom_presets'
};

const SAUDI_PLATFORMS = new Set(['salla', 'zid', 'noon', 'amazon', 'trendyol']);

function safeGetStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or privacy mode errors
  }
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

function formatAspectRatio(w: number, h: number): string {
  const divisor = gcd(w, h);
  const rw = Math.round(w / divisor);
  const rh = Math.round(h / divisor);
  if (rw > 30 || rh > 30) {
    return `${(w / h).toFixed(2)}:1`;
  }
  return `${rw}:${rh}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export class MarketplaceImageApp {
  private root: HTMLElement;
  private lang: Lang = 'ar';
  private theme: Theme = 'light';
  private presets: Preset[] = [];
  private selectedPresetIds = new Set<string>([
    'salla-product',
    'zid-product',
    'amazon-main',
    'noon-product',
    'trendyol-product'
  ]);
  private fitOverrides = new Map<string, FitMode>();

  // Global output settings
  private bgColor = '#FFFFFF';
  private bgTransparent = false;
  private outputFormat: OutputFormat = 'jpg';
  private quality = 0.9;
  private trimThreshold = 12;

  // Uploaded files & results
  private uploadedItems: UploadedItem[] = [];
  private validationIssues: FileValidationIssue[] = [];
  private results: ProcessedResultItem[] = [];

  // Processing state
  private isProcessing = false;
  private doneTasks = 0;
  private totalTasks = 0;
  private pool = new ImageWorkerPool();

  // Modals
  private showCustomModal = false;
  private zoomItem: ProcessedResultItem | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    this.loadPreferences();
    this.applyDocumentAttributes();
    this.render();
  }

  private t(key: keyof typeof arMessages, vars?: Record<string, string | number>): string {
    const dict = this.lang === 'ar' ? arMessages : enMessages;
    let text = dict[key] || arMessages[key] || key;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        text = text.replace(`{${k}}`, String(v));
      }
    }
    return text;
  }

  private loadPreferences(): void {
    const savedLang = safeGetStorage(STORAGE_KEYS.lang);
    if (savedLang === 'ar' || savedLang === 'en') {
      this.lang = savedLang;
    }

    const savedTheme = safeGetStorage(STORAGE_KEYS.theme);
    if (savedTheme === 'light' || savedTheme === 'dark') {
      this.theme = savedTheme;
    } else if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-color-scheme: dark)').matches
    ) {
      this.theme = 'dark';
    }

    const basePresets = (defaultPresetsData as Preset[]).map((p) => ({ ...p }));
    let customPresets: Preset[] = [];
    const rawCustom = safeGetStorage(STORAGE_KEYS.customPresets);
    if (rawCustom) {
      try {
        const parsed = JSON.parse(rawCustom);
        if (Array.isArray(parsed)) {
          customPresets = parsed;
        }
      } catch {
        customPresets = [];
      }
    }
    this.presets = [...basePresets, ...customPresets];
  }

  private saveCustomPresets(): void {
    const customOnly = this.presets.filter((p) => p.custom);
    safeSetStorage(STORAGE_KEYS.customPresets, JSON.stringify(customOnly));
  }

  private applyDocumentAttributes(): void {
    document.documentElement.lang = this.lang;
    document.documentElement.dir = this.lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.setAttribute('data-theme', this.theme);
    document.title = `${this.t('appTitle')} | Ahmed Marwan`;
  }

  private revokeResultUrls(): void {
    for (const r of this.results) {
      if (r.previewUrl) {
        URL.revokeObjectURL(r.previewUrl);
      }
    }
    this.results = [];
  }

  private clearAllUploadedFiles(): void {
    for (const item of this.uploadedItems) {
      if (item.originalThumbUrl) {
        URL.revokeObjectURL(item.originalThumbUrl);
      }
    }
    this.uploadedItems = [];
    this.validationIssues = [];
    this.revokeResultUrls();
    this.render();
  }

  private handleIncomingFiles(files: File[]): void {
    const { accepted, rejected } = validateImageFiles(
      files,
      this.uploadedItems.length
    );
    this.validationIssues = rejected;

    for (const file of accepted) {
      this.uploadedItems.push({
        id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        file
      });
    }
    this.render();
  }

  private async generateSamplePhotos(): Promise<void> {
    const samples: Array<{ name: string; bg: string; fg: string; w: number; h: number }> = [
      { name: 'عطر-عود-فاخر.png', bg: '#FFFFFF', fg: '#B8893B', w: 900, h: 1100 },
      { name: 'قهوة-مختصة-سعودية.png', bg: '#FFFFFF', fg: '#1E8E5A', w: 1200, h: 900 },
      { name: 'ساعة-يد-كلاسيكية.png', bg: '#FFFFFF', fg: '#2C3E5E', w: 1000, h: 1000 }
    ];

    const generatedFiles: File[] = [];
    for (const s of samples) {
      const canvas = document.createElement('canvas');
      canvas.width = s.w;
      canvas.height = s.h;
      const ctx = canvas.getContext('2d')!;
      // Pure white outer margin so auto-trim can be visibly demonstrated
      ctx.fillStyle = s.bg;
      ctx.fillRect(0, 0, s.w, s.h);

      // Draw product box in center occupying ~45% of canvas
      const pw = Math.round(s.w * 0.45);
      const ph = Math.round(s.h * 0.45);
      const px = Math.round((s.w - pw) / 2);
      const py = Math.round((s.h - ph) / 2);

      ctx.fillStyle = s.fg;
      ctx.fillRect(px, py, pw, ph);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 36px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('PRODUCT', s.w / 2, s.h / 2);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/png')
      );
      if (blob) {
        generatedFiles.push(new File([blob], s.name, { type: 'image/png' }));
      }
    }

    this.handleIncomingFiles(generatedFiles);
  }

  private async startBatchProcessing(): Promise<void> {
    const activePresets = this.presets.filter((p) =>
      this.selectedPresetIds.has(p.id)
    );
    if (this.uploadedItems.length === 0 || activePresets.length === 0) {
      return;
    }

    this.revokeResultUrls();
    this.isProcessing = true;
    this.doneTasks = 0;
    this.totalTasks = this.uploadedItems.length * activePresets.length;
    this.render();

    const tasks = this.uploadedItems.map((item) => ({
      imageId: item.id,
      fileName: item.file.name,
      fileBlob: item.file,
      presets: activePresets.map((preset) => {
        const fit = this.fitOverrides.get(preset.id) ?? preset.fit;
        const background = this.bgTransparent ? 'transparent' : this.bgColor;
        return {
          presetId: preset.id,
          platform: preset.platform,
          renderOptions: {
            targetWidth: preset.width,
            targetHeight: preset.height,
            fit,
            fillRatio: preset.fill_ratio || 0.85,
            background,
            format: this.outputFormat,
            quality: this.quality,
            maxBytes: preset.max_bytes,
            trimThreshold: this.trimThreshold
          }
        };
      })
    }));

    const itemMap = new Map(this.uploadedItems.map((i) => [i.id, i]));
    const presetMap = new Map(this.presets.map((p) => [p.id, p]));

    await this.pool.runBatch(tasks, {
      onPresetDone: (imageId, output) => {
        const srcItem = itemMap.get(imageId);
        const preset = presetMap.get(output.presetId);
        if (!srcItem || !preset) return;

        const previewUrl = URL.createObjectURL(output.previewBlob);
        this.results.push({
          id: `${imageId}-${output.presetId}`,
          imageId,
          originalFileName: srcItem.file.name,
          presetId: output.presetId,
          presetLabel: this.lang === 'ar' ? preset.label_ar : preset.label_en,
          platform: output.platform,
          outputFileName: output.outputFileName,
          fullBytes: new Uint8Array(output.fullBytes),
          previewUrl,
          byteSize: output.byteSize,
          width: output.width,
          height: output.height,
          qualityUsed: output.qualityUsed,
          exceededMaxBytes: output.exceededMaxBytes
        });
        this.doneTasks++;
        this.updateProgressLive();
      },
      onImageDone: (imageId, originalThumbBlob) => {
        const srcItem = itemMap.get(imageId);
        if (srcItem) {
          if (srcItem.originalThumbUrl) {
            URL.revokeObjectURL(srcItem.originalThumbUrl);
          }
          srcItem.originalThumbUrl = URL.createObjectURL(originalThumbBlob);
        }
      },
      onImageError: (_imageId, _error) => {
        this.validationIssues.push({
          fileName: itemMap.get(_imageId)?.file.name || 'image',
          reason: 'corrupt_image'
        });
      }
    });

    this.isProcessing = false;
    this.render();
  }

  private updateProgressLive(): void {
    const progressEl = this.root.querySelector<HTMLElement>('[data-role="progress-fill"]');
    const statusEl = this.root.querySelector<HTMLElement>('[data-role="progress-status"]');
    if (progressEl && this.totalTasks > 0) {
      const pct = Math.min(100, Math.round((this.doneTasks / this.totalTasks) * 100));
      progressEl.style.width = `${pct}%`;
    }
    if (statusEl) {
      statusEl.textContent = this.t('processingStatus', {
        done: this.doneTasks,
        total: this.totalTasks
      });
    }
  }

  private async downloadAllAsZip(): Promise<void> {
    if (this.results.length === 0) return;

    const { buildMarketplaceZip } = await import('../core/zip');
    const zipBytes = buildMarketplaceZip(
      this.results.map((r) => ({
        folder: r.platform,
        fileName: r.outputFileName,
        data: r.fullBytes
      }))
    );

    const blob = new Blob([zipBytes.buffer as ArrayBuffer], {
      type: 'application/zip'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `marketplace-images-${Date.now()}.zip`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }

  private downloadSingleResult(item: ProcessedResultItem): void {
    const mime = formatToMimeType(this.outputFormat);
    const blob = new Blob([item.fullBytes.buffer as ArrayBuffer], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = item.outputFileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }

  public render(): void {
    this.root.textContent = '';

    // 1. Top bar
    this.root.appendChild(this.buildTopBar());

    // 2. Main container
    const main = document.createElement('main');
    main.className = 'container';

    main.appendChild(this.buildHeroSection());
    main.appendChild(this.buildDropzoneSection());

    if (this.validationIssues.length > 0) {
      main.appendChild(this.buildValidationAlerts());
    }

    if (this.uploadedItems.length > 0) {
      main.appendChild(this.buildUploadedFilesPanel());
    }

    main.appendChild(this.buildPresetsSection());
    main.appendChild(this.buildSettingsAndActionSection());

    if (this.results.length > 0) {
      main.appendChild(this.buildResultsSection());
    }

    main.appendChild(this.buildHowItWorksSection());
    main.appendChild(this.buildFaqSection());

    this.root.appendChild(main);

    // 3. Footer
    this.root.appendChild(this.buildFooter());

    // 4. Modals
    if (this.showCustomModal) {
      this.root.appendChild(this.buildCustomPresetModal());
    }
    if (this.zoomItem) {
      this.root.appendChild(this.buildZoomModal(this.zoomItem));
    }
  }

  private buildTopBar(): HTMLElement {
    const header = document.createElement('header');
    header.className = 'top-bar';

    const inner = document.createElement('div');
    inner.className = 'container top-bar-inner';

    const brandGroup = document.createElement('div');
    brandGroup.className = 'brand-group';

    const logo = document.createElement('div');
    logo.className = 'brand-logo';
    logo.textContent = 'م';

    const title = document.createElement('h1');
    title.className = 'brand-title';
    title.textContent = this.t('appTitle');

    brandGroup.append(logo, title);

    const actions = document.createElement('div');
    actions.className = 'top-actions';

    const langBtn = document.createElement('button');
    langBtn.type = 'button';
    langBtn.className = 'btn';
    langBtn.dataset.testid = 'lang-toggle';
    langBtn.textContent = this.t('langToggle');
    langBtn.addEventListener('click', () => {
      this.lang = this.lang === 'ar' ? 'en' : 'ar';
      safeSetStorage(STORAGE_KEYS.lang, this.lang);
      this.applyDocumentAttributes();
      this.render();
    });

    const themeBtn = document.createElement('button');
    themeBtn.type = 'button';
    themeBtn.className = 'btn';
    themeBtn.dataset.testid = 'theme-toggle';
    themeBtn.setAttribute('aria-label', this.t('themeToggle'));
    themeBtn.textContent = this.theme === 'dark' ? '☀️' : '🌙';
    themeBtn.addEventListener('click', () => {
      this.theme = this.theme === 'dark' ? 'light' : 'dark';
      safeSetStorage(STORAGE_KEYS.theme, this.theme);
      this.applyDocumentAttributes();
      this.render();
    });

    const ghLink = document.createElement('a');
    ghLink.className = 'btn';
    ghLink.href = 'https://github.com/ahmed1blog-dot/marketplace-image-kit';
    ghLink.target = '_blank';
    ghLink.rel = 'noopener noreferrer';
    ghLink.textContent = '⭐ GitHub';

    actions.append(langBtn, themeBtn, ghLink);
    inner.append(brandGroup, actions);
    header.appendChild(inner);
    return header;
  }

  private buildHeroSection(): HTMLElement {
    const section = document.createElement('section');
    section.className = 'hero';

    const tagline = document.createElement('p');
    tagline.className = 'hero-tagline';
    tagline.textContent = this.t('appTagline');

    const stepsFlow = document.createElement('div');
    stepsFlow.className = 'steps-flow';

    const s1 = document.createElement('span');
    s1.className = `step-pill ${this.uploadedItems.length === 0 ? 'active' : ''}`;
    s1.textContent = this.t('step1');

    const arrow1 = document.createElement('span');
    arrow1.className = 'step-arrow';
    arrow1.textContent = this.lang === 'ar' ? '←' : '→';

    const s2 = document.createElement('span');
    s2.className = `step-pill ${this.uploadedItems.length > 0 && this.results.length === 0 ? 'active' : ''}`;
    s2.textContent = this.t('step2');

    const arrow2 = document.createElement('span');
    arrow2.className = 'step-arrow';
    arrow2.textContent = this.lang === 'ar' ? '←' : '→';

    const s3 = document.createElement('span');
    s3.className = `step-pill ${this.results.length > 0 ? 'active' : ''}`;
    s3.textContent = this.t('step3');

    stepsFlow.append(s1, arrow1, s2, arrow2, s3);

    const privacyWrap = document.createElement('div');
    const privacy = document.createElement('span');
    privacy.className = 'privacy-banner';
    privacy.textContent = this.t('privacyBadge');
    privacyWrap.appendChild(privacy);

    section.append(tagline, stepsFlow, privacyWrap);
    return section;
  }

  private buildDropzoneSection(): HTMLElement {
    const dropzone = document.createElement('section');
    dropzone.className = 'dropzone';
    dropzone.tabIndex = 0;
    dropzone.setAttribute('role', 'button');
    dropzone.setAttribute('aria-label', this.t('dropzoneTitle'));

    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.multiple = true;
    fileInput.accept = 'image/jpeg,image/png,image/webp';
    fileInput.style.display = 'none';
    fileInput.dataset.testid = 'file-input';
    fileInput.addEventListener('change', () => {
      if (fileInput.files && fileInput.files.length > 0) {
        this.handleIncomingFiles(Array.from(fileInput.files));
        fileInput.value = '';
      }
    });

    const icon = document.createElement('div');
    icon.className = 'dropzone-icon';
    icon.textContent = '📦';

    const title = document.createElement('h2');
    title.className = 'dropzone-title';
    title.textContent = this.t('dropzoneTitle');

    const subtitle = document.createElement('p');
    subtitle.className = 'dropzone-subtitle';
    subtitle.textContent = this.t('dropzoneSubtitle');

    const actions = document.createElement('div');
    actions.className = 'dropzone-actions';

    const browseBtn = document.createElement('button');
    browseBtn.type = 'button';
    browseBtn.className = 'btn btn-primary btn-lg';
    browseBtn.textContent = this.t('browseFilesBtn');
    browseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      fileInput.click();
    });

    const sampleBtn = document.createElement('button');
    sampleBtn.type = 'button';
    sampleBtn.className = 'btn btn-lg';
    sampleBtn.dataset.testid = 'load-sample-btn';
    sampleBtn.textContent = this.t('loadSampleBtn');
    sampleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      void this.generateSamplePhotos();
    });

    actions.append(browseBtn, sampleBtn);
    dropzone.append(fileInput, icon, title, subtitle, actions);

    dropzone.addEventListener('click', () => fileInput.click());
    dropzone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        fileInput.click();
      }
    });

    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('dragover');
    });
    dropzone.addEventListener('dragleave', () => {
      dropzone.classList.remove('dragover');
    });
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('dragover');
      if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
        this.handleIncomingFiles(Array.from(e.dataTransfer.files));
      }
    });

    return dropzone;
  }

  private buildValidationAlerts(): HTMLElement {
    const list = document.createElement('div');
    list.className = 'alert-list';
    list.setAttribute('role', 'alert');

    for (const issue of this.validationIssues) {
      const item = document.createElement('div');
      item.className = 'alert-item';
      let reasonText = this.t('errUnsupportedType');
      if (issue.reason === 'file_too_large') reasonText = this.t('errFileTooLarge');
      if (issue.reason === 'too_many_files') reasonText = this.t('errTooManyFiles');
      if (issue.reason === 'corrupt_image') reasonText = this.t('errCorruptImage');

      item.textContent = `${issue.fileName}: ${reasonText}`;
      list.appendChild(item);
    }
    return list;
  }

  private buildUploadedFilesPanel(): HTMLElement {
    const panel = document.createElement('section');
    panel.className = 'uploaded-panel';

    const header = document.createElement('div');
    header.className = 'panel-header';

    const title = document.createElement('h2');
    title.className = 'panel-title';
    title.textContent = `${this.t('uploadedFilesHeader')} (${this.uploadedItems.length})`;

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'btn';
    clearBtn.textContent = this.t('clearAllFiles');
    clearBtn.addEventListener('click', () => this.clearAllUploadedFiles());

    header.append(title, clearBtn);

    const chips = document.createElement('div');
    chips.className = 'file-chips';

    for (const item of this.uploadedItems) {
      const chip = document.createElement('div');
      chip.className = 'file-chip';

      const nameSpan = document.createElement('span');
      nameSpan.textContent = `${item.file.name} (${formatBytes(item.file.size)})`;

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'file-chip-remove';
      removeBtn.textContent = '×';
      removeBtn.setAttribute('aria-label', `Remove ${item.file.name}`);
      removeBtn.addEventListener('click', () => {
        if (item.originalThumbUrl) {
          URL.revokeObjectURL(item.originalThumbUrl);
        }
        this.uploadedItems = this.uploadedItems.filter((u) => u.id !== item.id);
        this.render();
      });

      chip.append(nameSpan, removeBtn);
      chips.appendChild(chip);
    }

    panel.append(header, chips);
    return panel;
  }

  private buildPresetsSection(): HTMLElement {
    const section = document.createElement('section');
    section.className = 'presets-section';

    const header = document.createElement('div');
    header.className = 'panel-header';

    const title = document.createElement('h2');
    title.className = 'panel-title';
    title.textContent = this.t('platformsHeader');

    const toolbar = document.createElement('div');
    toolbar.className = 'presets-toolbar';

    const selectAllBtn = document.createElement('button');
    selectAllBtn.type = 'button';
    selectAllBtn.className = 'btn';
    selectAllBtn.dataset.testid = 'select-all-presets';
    selectAllBtn.textContent = this.t('selectAllBtn');
    selectAllBtn.addEventListener('click', () => {
      for (const p of this.presets) this.selectedPresetIds.add(p.id);
      this.render();
    });

    const selectSaudiBtn = document.createElement('button');
    selectSaudiBtn.type = 'button';
    selectSaudiBtn.className = 'btn';
    selectSaudiBtn.dataset.testid = 'select-saudi-presets';
    selectSaudiBtn.textContent = this.t('selectSaudiBtn');
    selectSaudiBtn.addEventListener('click', () => {
      this.selectedPresetIds.clear();
      for (const p of this.presets) {
        if (SAUDI_PLATFORMS.has(p.platform)) {
          this.selectedPresetIds.add(p.id);
        }
      }
      this.render();
    });

    const deselectBtn = document.createElement('button');
    deselectBtn.type = 'button';
    deselectBtn.className = 'btn';
    deselectBtn.dataset.testid = 'deselect-all-presets';
    deselectBtn.textContent = this.t('deselectAllBtn');
    deselectBtn.addEventListener('click', () => {
      this.selectedPresetIds.clear();
      this.render();
    });

    const addCustomBtn = document.createElement('button');
    addCustomBtn.type = 'button';
    addCustomBtn.className = 'btn';
    addCustomBtn.dataset.testid = 'add-custom-preset-btn';
    addCustomBtn.textContent = this.t('addCustomPresetBtn');
    addCustomBtn.addEventListener('click', () => {
      this.showCustomModal = true;
      this.render();
    });

    toolbar.append(selectAllBtn, selectSaudiBtn, deselectBtn, addCustomBtn);
    header.append(title, toolbar);

    const grid = document.createElement('div');
    grid.className = 'presets-grid';

    for (const preset of this.presets) {
      const isSelected = this.selectedPresetIds.has(preset.id);
      const card = document.createElement('div');
      card.className = `preset-card ${isSelected ? 'selected' : ''}`;
      card.dataset.presetId = preset.id;

      const top = document.createElement('div');
      top.className = 'preset-card-top';

      const checkLabel = document.createElement('label');
      checkLabel.className = 'preset-check-label';

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = isSelected;
      checkbox.addEventListener('change', () => {
        if (checkbox.checked) {
          this.selectedPresetIds.add(preset.id);
        } else {
          this.selectedPresetIds.delete(preset.id);
        }
        this.render();
      });

      const nameSpan = document.createElement('span');
      nameSpan.textContent = this.lang === 'ar' ? preset.label_ar : preset.label_en;
      checkLabel.append(checkbox, nameSpan);

      const badge = document.createElement('span');
      if (preset.custom) {
        badge.className = 'preset-badge custom';
        badge.textContent = this.t('customBadge');
      } else if (preset.verified) {
        badge.className = 'preset-badge verified';
        badge.textContent = this.t('verifiedBadge');
      } else {
        badge.className = 'preset-badge unverified';
        badge.textContent = this.t('unverifiedBadge');
      }

      top.append(checkLabel, badge);

      const meta = document.createElement('div');
      meta.className = 'preset-meta';
      const dimSpan = document.createElement('span');
      dimSpan.textContent = `${preset.width} × ${preset.height} px`;
      const ratioSpan = document.createElement('span');
      ratioSpan.textContent = `(${formatAspectRatio(preset.width, preset.height)})`;
      meta.append(dimSpan, ratioSpan);

      const notes = document.createElement('p');
      notes.className = 'preset-notes';
      notes.textContent = preset.notes_ar;

      const controls = document.createElement('div');
      controls.className = 'preset-controls';

      const fitSelect = document.createElement('select');
      fitSelect.className = 'preset-fit-select';
      fitSelect.setAttribute('aria-label', this.t('fitLabel'));
      const currentFit = this.fitOverrides.get(preset.id) ?? preset.fit;

      const modes: Array<{ value: FitMode; label: string }> = [
        { value: 'pad', label: this.t('fitPad') },
        { value: 'smart-pad', label: this.t('fitSmartPad') },
        { value: 'cover', label: this.t('fitCover') }
      ];

      for (const m of modes) {
        const opt = document.createElement('option');
        opt.value = m.value;
        opt.textContent = m.label;
        opt.selected = m.value === currentFit;
        fitSelect.appendChild(opt);
      }

      fitSelect.addEventListener('click', (e) => e.stopPropagation());
      fitSelect.addEventListener('change', () => {
        this.fitOverrides.set(preset.id, fitSelect.value as FitMode);
      });

      controls.appendChild(fitSelect);

      if (preset.custom) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn';
        delBtn.textContent = this.t('deleteCustomBtn');
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.presets = this.presets.filter((p) => p.id !== preset.id);
          this.selectedPresetIds.delete(preset.id);
          this.saveCustomPresets();
          this.render();
        });
        controls.appendChild(delBtn);
      }

      card.addEventListener('click', (e) => {
        if (
          e.target instanceof HTMLInputElement ||
          e.target instanceof HTMLSelectElement ||
          e.target instanceof HTMLButtonElement ||
          e.target instanceof HTMLLabelElement
        ) {
          return;
        }
        if (this.selectedPresetIds.has(preset.id)) {
          this.selectedPresetIds.delete(preset.id);
        } else {
          this.selectedPresetIds.add(preset.id);
        }
        this.render();
      });

      card.append(top, meta, notes, controls);
      grid.appendChild(card);
    }

    section.append(header, grid);
    return section;
  }

  private buildSettingsAndActionSection(): HTMLElement {
    const section = document.createElement('section');
    section.className = 'settings-bar';

    const title = document.createElement('h2');
    title.className = 'panel-title';
    title.style.marginBottom = '16px';
    title.textContent = this.t('optionsHeader');

    const grid = document.createElement('div');
    grid.className = 'settings-grid';

    // 1. Background Color + Transparent
    const bgGroup = document.createElement('div');
    bgGroup.className = 'field-group';
    const bgLabel = document.createElement('label');
    bgLabel.textContent = this.t('bgColorLabel');

    const bgRow = document.createElement('div');
    bgRow.className = 'field-row';

    const colorInput = document.createElement('input');
    colorInput.type = 'color';
    colorInput.value = this.bgColor;
    colorInput.disabled = this.bgTransparent;
    colorInput.addEventListener('input', () => {
      this.bgColor = colorInput.value.toUpperCase();
    });

    const transparentLabel = document.createElement('label');
    transparentLabel.style.display = 'flex';
    transparentLabel.style.alignItems = 'center';
    transparentLabel.style.gap = '6px';
    transparentLabel.style.fontWeight = '500';
    transparentLabel.style.fontSize = '0.84rem';

    const transparentCheck = document.createElement('input');
    transparentCheck.type = 'checkbox';
    transparentCheck.checked = this.bgTransparent;
    transparentCheck.disabled = this.outputFormat === 'jpg';
    transparentCheck.addEventListener('change', () => {
      this.bgTransparent = transparentCheck.checked;
      this.render();
    });

    const transSpan = document.createElement('span');
    transSpan.textContent = this.t('bgTransparentLabel');
    transparentLabel.append(transparentCheck, transSpan);

    bgRow.append(colorInput, transparentLabel);
    bgGroup.append(bgLabel, bgRow);

    // 2. Output Format
    const fmtGroup = document.createElement('div');
    fmtGroup.className = 'field-group';
    const fmtLabel = document.createElement('label');
    fmtLabel.textContent = this.t('formatLabel');

    const fmtSelect = document.createElement('select');
    fmtSelect.className = 'input-control';
    for (const f of ['jpg', 'webp', 'png'] as OutputFormat[]) {
      const opt = document.createElement('option');
      opt.value = f;
      opt.textContent = f.toUpperCase();
      opt.selected = f === this.outputFormat;
      fmtSelect.appendChild(opt);
    }
    fmtSelect.addEventListener('change', () => {
      this.outputFormat = fmtSelect.value as OutputFormat;
      if (this.outputFormat === 'jpg') {
        this.bgTransparent = false;
      }
      this.render();
    });
    fmtGroup.append(fmtLabel, fmtSelect);

    // 3. Quality Slider
    const qualGroup = document.createElement('div');
    qualGroup.className = 'field-group';
    const qualLabel = document.createElement('label');
    qualLabel.textContent = `${this.t('qualityLabel')}: ${Math.round(this.quality * 100)}%`;

    const qualInput = document.createElement('input');
    qualInput.type = 'range';
    qualInput.min = '0.7';
    qualInput.max = '1';
    qualInput.step = '0.05';
    qualInput.value = String(this.quality);
    qualInput.disabled = this.outputFormat === 'png';
    qualInput.addEventListener('input', () => {
      this.quality = parseFloat(qualInput.value);
      qualLabel.textContent = `${this.t('qualityLabel')}: ${Math.round(this.quality * 100)}%`;
    });
    qualGroup.append(qualLabel, qualInput);

    // 4. Trim Threshold Slider
    const trimGroup = document.createElement('div');
    trimGroup.className = 'field-group';
    const trimLabel = document.createElement('label');
    trimLabel.textContent = `${this.t('trimThresholdLabel')}: ${this.trimThreshold}`;

    const trimInput = document.createElement('input');
    trimInput.type = 'range';
    trimInput.min = '4';
    trimInput.max = '45';
    trimInput.step = '1';
    trimInput.value = String(this.trimThreshold);
    trimInput.addEventListener('input', () => {
      this.trimThreshold = parseInt(trimInput.value, 10);
      trimLabel.textContent = `${this.t('trimThresholdLabel')}: ${this.trimThreshold}`;
    });
    trimGroup.append(trimLabel, trimInput);

    grid.append(bgGroup, fmtGroup, qualGroup, trimGroup);

    // Action Footer with Live Counter
    const footer = document.createElement('div');
    footer.className = 'action-footer';

    const counterEl = document.createElement('div');
    counterEl.className = 'live-counter';
    counterEl.setAttribute('aria-live', 'polite');

    const plannedCount =
      this.results.length > 0
        ? this.results.length
        : this.uploadedItems.length * this.selectedPresetIds.size;

    if (plannedCount > 0) {
      const savedMinutes = Math.max(1, Math.round((plannedCount * 50) / 60));
      counterEl.textContent = this.t('liveCounterTemplate', {
        count: plannedCount,
        minutes: savedMinutes
      });
    } else {
      counterEl.textContent = this.t('liveCounterIdle');
    }

    const btnGroup = document.createElement('div');
    btnGroup.className = 'field-row';

    if (this.isProcessing) {
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'btn btn-lg';
      cancelBtn.textContent = this.t('cancelBtn');
      cancelBtn.addEventListener('click', () => {
        this.pool.cancelCurrentBatch();
      });
      btnGroup.appendChild(cancelBtn);
    } else {
      const processBtn = document.createElement('button');
      processBtn.type = 'button';
      processBtn.className = 'btn btn-primary btn-lg';
      processBtn.dataset.testid = 'process-btn';
      processBtn.disabled =
        this.uploadedItems.length === 0 || this.selectedPresetIds.size === 0;
      processBtn.textContent = this.t('processBtn');
      processBtn.addEventListener('click', () => {
        void this.startBatchProcessing();
      });
      btnGroup.appendChild(processBtn);
    }

    if (this.results.length > 0 && !this.isProcessing) {
      const zipBtn = document.createElement('button');
      zipBtn.type = 'button';
      zipBtn.className = 'btn btn-primary btn-lg';
      zipBtn.dataset.testid = 'download-zip-btn';
      zipBtn.textContent = `⬇ ${this.t('downloadZipBtn')}`;
      zipBtn.addEventListener('click', () => {
        void this.downloadAllAsZip();
      });
      btnGroup.appendChild(zipBtn);
    }

    footer.append(counterEl, btnGroup);
    section.append(title, grid, footer);

    if (this.isProcessing) {
      const progressWrap = document.createElement('div');
      progressWrap.className = 'progress-wrapper';

      const statusText = document.createElement('div');
      statusText.dataset.role = 'progress-status';
      statusText.style.fontSize = '0.86rem';
      statusText.style.marginBottom = '6px';
      statusText.textContent = this.t('processingStatus', {
        done: this.doneTasks,
        total: this.totalTasks
      });

      const barBg = document.createElement('div');
      barBg.className = 'progress-bar-bg';

      const barFill = document.createElement('div');
      barFill.className = 'progress-bar-fill';
      barFill.dataset.role = 'progress-fill';

      barBg.appendChild(barFill);
      progressWrap.append(statusText, barBg);
      section.appendChild(progressWrap);
    }

    return section;
  }

  private buildResultsSection(): HTMLElement {
    const section = document.createElement('section');
    section.className = 'results-section';
    section.setAttribute('aria-live', 'polite');

    const grid = document.createElement('div');
    grid.className = 'results-grid';

    const itemMap = new Map(this.uploadedItems.map((i) => [i.id, i]));

    for (const r of this.results) {
      const card = document.createElement('article');
      card.className = 'result-card';
      card.dataset.testid = 'result-card';

      const thumbPair = document.createElement('div');
      thumbPair.className = 'result-thumb-pair';
      thumbPair.title = this.t('zoomPreviewBtn');
      thumbPair.addEventListener('click', () => {
        this.zoomItem = r;
        this.render();
      });

      // Before box
      const beforeBox = document.createElement('div');
      beforeBox.className = 'result-thumb-box';
      const origItem = itemMap.get(r.imageId);
      if (origItem?.originalThumbUrl) {
        const beforeImg = document.createElement('img');
        beforeImg.src = origItem.originalThumbUrl;
        beforeImg.alt = r.originalFileName;
        beforeImg.loading = 'lazy';
        beforeBox.appendChild(beforeImg);
      }
      const beforeTag = document.createElement('span');
      beforeTag.className = 'thumb-tag';
      beforeTag.textContent = this.t('modalBefore');
      beforeBox.appendChild(beforeTag);

      // After box
      const afterBox = document.createElement('div');
      afterBox.className = 'result-thumb-box';
      const afterImg = document.createElement('img');
      afterImg.src = r.previewUrl;
      afterImg.alt = r.outputFileName;
      afterImg.loading = 'lazy';
      const afterTag = document.createElement('span');
      afterTag.className = 'thumb-tag';
      afterTag.textContent = `${r.width}×${r.height}`;
      afterBox.append(afterImg, afterTag);

      thumbPair.append(beforeBox, afterBox);

      const info = document.createElement('div');
      info.className = 'result-info';

      const presetTitle = document.createElement('div');
      presetTitle.style.fontWeight = '700';
      presetTitle.style.fontSize = '0.88rem';
      presetTitle.textContent = r.presetLabel;

      const fileNameEl = document.createElement('div');
      fileNameEl.className = 'result-filename';
      fileNameEl.textContent = r.outputFileName;

      const meta = document.createElement('div');
      meta.className = 'result-meta';
      const sizeSpan = document.createElement('span');
      sizeSpan.textContent = formatBytes(r.byteSize);
      const dimSpan = document.createElement('span');
      dimSpan.textContent = `${r.width} × ${r.height}`;
      meta.append(sizeSpan, dimSpan);

      info.append(presetTitle, fileNameEl, meta);

      if (r.exceededMaxBytes) {
        const warn = document.createElement('div');
        warn.className = 'result-warn';
        warn.textContent = this.t('maxBytesWarning');
        info.appendChild(warn);
      }

      const actionsRow = document.createElement('div');
      actionsRow.style.display = 'flex';
      actionsRow.style.gap = '6px';
      actionsRow.style.marginTop = '8px';

      const dlBtn = document.createElement('button');
      dlBtn.type = 'button';
      dlBtn.className = 'btn btn-primary';
      dlBtn.style.flex = '1';
      dlBtn.textContent = `⬇ ${this.t('downloadSingleBtn')}`;
      dlBtn.addEventListener('click', () => this.downloadSingleResult(r));

      const zoomBtn = document.createElement('button');
      zoomBtn.type = 'button';
      zoomBtn.className = 'btn';
      zoomBtn.textContent = '🔍';
      zoomBtn.setAttribute('aria-label', this.t('zoomPreviewBtn'));
      zoomBtn.addEventListener('click', () => {
        this.zoomItem = r;
        this.render();
      });

      actionsRow.append(dlBtn, zoomBtn);
      info.appendChild(actionsRow);

      card.append(thumbPair, info);
      grid.appendChild(card);
    }

    section.appendChild(grid);
    return section;
  }

  private buildCustomPresetModal(): HTMLElement {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) {
        this.showCustomModal = false;
        this.render();
      }
    });

    const card = document.createElement('div');
    card.className = 'modal-card';
    card.style.maxWidth = '460px';

    const title = document.createElement('h3');
    title.style.marginTop = '0';
    title.textContent = this.t('customModalTitle');

    const form = document.createElement('form');
    form.style.display = 'grid';
    form.style.gap = '12px';

    const nameGroup = document.createElement('div');
    nameGroup.className = 'field-group';
    const nameLabel = document.createElement('label');
    nameLabel.textContent = this.t('customNameLabel');
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.required = true;
    nameInput.className = 'input-control';
    nameInput.placeholder = 'مثلاً: بنر متجري';
    nameInput.dataset.testid = 'custom-name-input';
    nameGroup.append(nameLabel, nameInput);

    const wGroup = document.createElement('div');
    wGroup.className = 'field-group';
    const wLabel = document.createElement('label');
    wLabel.textContent = this.t('customWidthLabel');
    const wInput = document.createElement('input');
    wInput.type = 'number';
    wInput.min = '50';
    wInput.max = '6000';
    wInput.value = '1200';
    wInput.required = true;
    wInput.className = 'input-control';
    wInput.dataset.testid = 'custom-width-input';
    wGroup.append(wLabel, wInput);

    const hGroup = document.createElement('div');
    hGroup.className = 'field-group';
    const hLabel = document.createElement('label');
    hLabel.textContent = this.t('customHeightLabel');
    const hInput = document.createElement('input');
    hInput.type = 'number';
    hInput.min = '50';
    hInput.max = '6000';
    hInput.value = '1200';
    hInput.required = true;
    hInput.className = 'input-control';
    hInput.dataset.testid = 'custom-height-input';
    hGroup.append(hLabel, hInput);

    const fitGroup = document.createElement('div');
    fitGroup.className = 'field-group';
    const fitLabel = document.createElement('label');
    fitLabel.textContent = this.t('fitLabel');
    const fitSelect = document.createElement('select');
    fitSelect.className = 'input-control';
    for (const m of [
      { value: 'pad', label: this.t('fitPad') },
      { value: 'smart-pad', label: this.t('fitSmartPad') },
      { value: 'cover', label: this.t('fitCover') }
    ]) {
      const opt = document.createElement('option');
      opt.value = m.value;
      opt.textContent = m.label;
      fitSelect.appendChild(opt);
    }
    fitGroup.append(fitLabel, fitSelect);

    const btnRow = document.createElement('div');
    btnRow.className = 'field-row';
    btnRow.style.justifyContent = 'flex-end';
    btnRow.style.marginTop = '8px';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn';
    cancelBtn.textContent = this.t('customCancelBtn');
    cancelBtn.addEventListener('click', () => {
      this.showCustomModal = false;
      this.render();
    });

    const saveBtn = document.createElement('button');
    saveBtn.type = 'submit';
    saveBtn.className = 'btn btn-primary';
    saveBtn.dataset.testid = 'custom-save-btn';
    saveBtn.textContent = this.t('customSaveBtn');

    btnRow.append(cancelBtn, saveBtn);
    form.append(nameGroup, wGroup, hGroup, fitGroup, btnRow);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const label = nameInput.value.trim();
      const width = Math.max(50, Math.min(6000, parseInt(wInput.value, 10) || 1000));
      const height = Math.max(50, Math.min(6000, parseInt(hInput.value, 10) || 1000));
      if (!label) return;

      const newPreset: Preset = {
        id: `custom-${Date.now()}`,
        platform: 'custom',
        label_ar: label,
        label_en: label,
        width,
        height,
        fit: fitSelect.value as FitMode,
        fill_ratio: 0.85,
        background: this.bgColor,
        format: this.outputFormat,
        max_bytes: null,
        notes_ar: `${width}×${height}`,
        source_url: '',
        verified: true,
        verified_at: new Date().toISOString().slice(0, 10),
        custom: true
      };

      this.presets.push(newPreset);
      this.selectedPresetIds.add(newPreset.id);
      this.saveCustomPresets();
      this.showCustomModal = false;
      this.render();
    });

    card.append(title, form);
    backdrop.appendChild(card);
    return backdrop;
  }

  private buildZoomModal(item: ProcessedResultItem): HTMLElement {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) {
        this.zoomItem = null;
        this.render();
      }
    });

    const card = document.createElement('div');
    card.className = 'modal-card';

    const top = document.createElement('div');
    top.className = 'panel-header';

    const title = document.createElement('h3');
    title.style.margin = '0';
    title.textContent = item.outputFileName;

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'btn';
    closeBtn.textContent = this.t('modalClose');
    closeBtn.addEventListener('click', () => {
      this.zoomItem = null;
      this.render();
    });

    top.append(title, closeBtn);

    const grid = document.createElement('div');
    grid.className = 'zoom-grid';

    const origItem = this.uploadedItems.find((u) => u.id === item.imageId);

    const beforePane = document.createElement('div');
    beforePane.className = 'zoom-pane';
    const beforeHeading = document.createElement('h4');
    beforeHeading.style.margin = '0 0 8px';
    beforeHeading.textContent = this.t('modalBefore');
    beforePane.appendChild(beforeHeading);
    if (origItem?.originalThumbUrl) {
      const bImg = document.createElement('img');
      bImg.src = origItem.originalThumbUrl;
      bImg.alt = item.originalFileName;
      beforePane.appendChild(bImg);
    }

    const afterPane = document.createElement('div');
    afterPane.className = 'zoom-pane';
    const afterHeading = document.createElement('h4');
    afterHeading.style.margin = '0 0 8px';
    afterHeading.textContent = this.t('modalAfter', { preset: item.presetLabel });
    const aImg = document.createElement('img');
    aImg.src = item.previewUrl;
    aImg.alt = item.outputFileName;
    afterPane.append(afterHeading, aImg);

    grid.append(beforePane, afterPane);
    card.append(top, grid);
    backdrop.appendChild(card);
    return backdrop;
  }

  private buildHowItWorksSection(): HTMLElement {
    const section = document.createElement('section');
    section.className = 'info-section';

    const title = document.createElement('h2');
    title.className = 'panel-title';
    title.textContent = this.t('howItWorksTitle');

    const cards = document.createElement('div');
    cards.className = 'steps-cards';

    const steps = [
      { t: this.t('howStep1Title'), d: this.t('howStep1Desc') },
      { t: this.t('howStep2Title'), d: this.t('howStep2Desc') },
      { t: this.t('howStep3Title'), d: this.t('howStep3Desc') }
    ];

    for (const s of steps) {
      const c = document.createElement('div');
      c.className = 'step-card';
      const h3 = document.createElement('h3');
      h3.textContent = s.t;
      const p = document.createElement('p');
      p.textContent = s.d;
      c.append(h3, p);
      cards.appendChild(c);
    }

    section.append(title, cards);
    return section;
  }

  private buildFaqSection(): HTMLElement {
    const section = document.createElement('section');
    section.className = 'info-section';

    const title = document.createElement('h2');
    title.className = 'panel-title';
    title.textContent = this.t('faqTitle');

    const list = document.createElement('div');
    list.className = 'faq-list';

    const faqs = [
      { q: this.t('faq1Q'), a: this.t('faq1A') },
      { q: this.t('faq2Q'), a: this.t('faq2A') },
      { q: this.t('faq3Q'), a: this.t('faq3A') },
      { q: this.t('faq4Q'), a: this.t('faq4A') }
    ];

    for (const f of faqs) {
      const details = document.createElement('details');
      details.className = 'faq-item';
      const summary = document.createElement('summary');
      summary.textContent = f.q;
      const p = document.createElement('p');
      p.textContent = f.a;
      details.append(summary, p);
      list.appendChild(details);
    }

    section.append(title, list);
    return section;
  }

  private buildFooter(): HTMLElement {
    const footer = document.createElement('footer');
    footer.className = 'site-footer';

    const inner = document.createElement('div');
    inner.className = 'container footer-inner';

    const bottom = document.createElement('div');
    bottom.className = 'footer-bottom';

    const madeBy = document.createElement('span');
    madeBy.textContent = `${this.t('footerMadeBy')} — `;
    const siteLink = document.createElement('a');
    siteLink.href = 'https://ahmedqa.com';
    siteLink.target = '_blank';
    siteLink.rel = 'noopener noreferrer';
    siteLink.textContent = 'ahmedqa.com';
    madeBy.appendChild(siteLink);

    const social = document.createElement('span');
    const igLink = document.createElement('a');
    igLink.href = 'https://www.instagram.com/qqad7';
    igLink.target = '_blank';
    igLink.rel = 'noopener noreferrer';
    igLink.textContent = '@qqad7';
    social.appendChild(igLink);

    bottom.append(madeBy, social);
    inner.appendChild(bottom);
    footer.appendChild(inner);
    return footer;
  }
}
