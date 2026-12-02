/**
 * ErrorBookService
 * Gère le stockage et la synchronisation locale + Cloud (Supabase) des questions ratées (QCM & Flashcards).
 */
import { supabase } from './supabase';
import { safeSetItem } from './storage';

export interface ErrorQuestionItem {
  id: string; // Unique error record ID
  type: 'mcq' | 'flashcard';
  courseId: string;
  courseName: string;
  folderPath?: string[];
  question: string;
  context?: string; // Mise en situation / cas clinique associé
  // Pour les QCM :
  options?: string[];
  correctAnswers?: string[];
  userSelected?: string[];
  explanation?: string;
  isSingleItem?: boolean; // true = item isolé (Vrai/Faux), false/undefined = QCM complet
  // Pour les Flashcards / QCM avec schémas :
  front?: string;
  back?: string;
  image?: string;
  images?: string[];
  // Métadonnées :
  failedAt: string; // ISO date
  failCount: number;
  lastReviewedAt?: string;
}

const STORAGE_KEY = 'sofia_error_book';

export const ErrorBookService = {
  getErrors(): ErrorQuestionItem[] {
    try {
      const data = localStorage.getItem(STORAGE_KEY);
      if (!data) return [];
      const parsed = JSON.parse(data);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.error('Failed to load error book:', e);
      return [];
    }
  },

  saveErrors(items: ErrorQuestionItem[], syncCloud = true): void {
    try {
      safeSetItem(STORAGE_KEY, JSON.stringify(items));
      window.dispatchEvent(new CustomEvent('sofia-error-book-updated'));
      if (syncCloud) {
        this.syncToCloud(items).catch((err) => {
          console.warn('[ErrorBook] Cloud sync failed (saved locally):', err);
        });
      }
    } catch (e) {
      console.error('Failed to save error book:', e);
    }
  },

  async syncToCloud(items: ErrorQuestionItem[]): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    // Keep cloud payload lean (strip huge inline base64 images > 80KB if any)
    const cloudItems = items.map(item => ({
      ...item,
      image: item.image && item.image.startsWith('data:') && item.image.length > 80000 ? undefined : item.image,
      images: item.images
        ? item.images.filter(img => !(img.startsWith('data:') && img.length > 80000))
        : undefined
    }));

    const { data: profileData } = await supabase
      .from('profiles')
      .select('preferences')
      .eq('id', user.id)
      .maybeSingle();

    const currentPrefs = (profileData?.preferences && typeof profileData.preferences === 'object')
      ? profileData.preferences
      : {};

    await supabase
      .from('profiles')
      .update({
        preferences: {
          ...currentPrefs,
          error_book: cloudItems
        }
      })
      .eq('id', user.id);
  },

  hydrateFromCloud(cloudItems?: ErrorQuestionItem[]): void {
    if (!Array.isArray(cloudItems)) {
      // First time syncing an existing local error book to cloud
      const local = this.getErrors();
      if (local.length > 0) {
        this.syncToCloud(local).catch(() => {});
      }
      return;
    }

    const local = this.getErrors();
    if (local.length === 0) {
      this.saveErrors(cloudItems, false);
      return;
    }

    // Merge local & cloud by unique key (including single-item option if applicable), preferring newest failedAt
    const mergedMap = new Map<string, ErrorQuestionItem>();
    const makeKey = (it: ErrorQuestionItem) => {
      const base = `${it.type}::${it.courseId}::${(it.question || it.front || it.id).trim()}`;
      return it.isSingleItem ? `${base}::item::${(it.options?.[0] || '').trim()}` : base;
    };

    for (const item of cloudItems) {
      mergedMap.set(makeKey(item), item);
    }
    let hasNewLocal = false;
    for (const item of local) {
      const k = makeKey(item);
      const existing = mergedMap.get(k);
      if (!existing || new Date(item.failedAt).getTime() > new Date(existing.failedAt).getTime()) {
        mergedMap.set(k, item);
        hasNewLocal = true;
      }
    }

    const merged = Array.from(mergedMap.values()).sort(
      (a, b) => new Date(b.failedAt).getTime() - new Date(a.failedAt).getTime()
    );
    this.saveErrors(merged, hasNewLocal);
  },

  addMCQError(params: {
    courseId: string;
    courseName: string;
    question: string;
    options: string[];
    correctAnswers: string[];
    userSelected: string[];
    explanation?: string;
    folderPath?: string[];
    context?: string;
    images?: string[];
    isSingleItem?: boolean;
  }): void {
    const list = this.getErrors();
    const isSingle = Boolean(params.isSingleItem && params.options.length === 1);
    const singleOpt = isSingle ? params.options[0].trim() : '';

    const existingIndex = list.findIndex(item => {
      if (item.type !== 'mcq' || item.courseId !== params.courseId) return false;
      if (item.question.trim() !== params.question.trim()) return false;
      if (isSingle) {
        return Boolean(item.isSingleItem) && item.options?.[0]?.trim() === singleOpt;
      }
      return !item.isSingleItem;
    });

    const cleanImages = params.images && params.images.length > 0 ? params.images : undefined;

    if (existingIndex >= 0) {
      const existing = list[existingIndex];
      list[existingIndex] = {
        ...existing,
        userSelected: params.userSelected,
        options: params.options,
        correctAnswers: params.correctAnswers,
        explanation: params.explanation || existing.explanation,
        folderPath: params.folderPath || existing.folderPath,
        context: params.context || existing.context,
        images: cleanImages || existing.images,
        image: cleanImages?.[0] || existing.image,
        isSingleItem: isSingle || undefined,
        failedAt: new Date().toISOString(),
        failCount: (existing.failCount || 1) + 1,
      };
    } else {
      list.unshift({
        id: crypto.randomUUID(),
        type: 'mcq',
        courseId: params.courseId,
        courseName: params.courseName,
        question: params.question,
        context: params.context,
        options: params.options,
        correctAnswers: params.correctAnswers,
        userSelected: params.userSelected,
        explanation: params.explanation,
        folderPath: params.folderPath,
        images: cleanImages,
        image: cleanImages?.[0],
        isSingleItem: isSingle || undefined,
        failedAt: new Date().toISOString(),
        failCount: 1,
      });
    }

    this.saveErrors(list);
  },

  addFlashcardError(params: {
    courseId: string;
    courseName: string;
    front: string;
    back: string;
    image?: string;
    folderPath?: string[];
  }): void {
    const list = this.getErrors();
    const existingIndex = list.findIndex(
      item => item.type === 'flashcard' && item.courseId === params.courseId && item.front?.trim() === params.front.trim()
    );

    if (existingIndex >= 0) {
      const existing = list[existingIndex];
      list[existingIndex] = {
        ...existing,
        back: params.back,
        image: params.image || existing.image,
        folderPath: params.folderPath || existing.folderPath,
        failedAt: new Date().toISOString(),
        failCount: (existing.failCount || 1) + 1,
      };
    } else {
      list.unshift({
        id: crypto.randomUUID(),
        type: 'flashcard',
        courseId: params.courseId,
        courseName: params.courseName,
        question: params.front,
        front: params.front,
        back: params.back,
        image: params.image,
        folderPath: params.folderPath,
        failedAt: new Date().toISOString(),
        failCount: 1,
      });
    }

    this.saveErrors(list);
  },

  removeError(id: string): void {
    const list = this.getErrors().filter(item => item.id !== id);
    this.saveErrors(list);
  },

  clearErrors(): void {
    this.saveErrors([]);
  },
};

