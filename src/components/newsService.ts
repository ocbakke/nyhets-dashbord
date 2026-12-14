import { supabase } from '../services/supabaseClient';
import { PriorityTag, type NewsItem } from '../types';

type NewsItemRow = {
  id: string | number | null;
  title: string | null;
  source: string | null;
  published_at: string | null;
  url: string | null;
  description: string | null;
  gemini_score: number | null;
  gemini_reasoning: string | null;
  priority_tag: string | null;
  ai_summary: string | null;
  news_item_handling?: { news_item_id: string | number; handled_at?: string } | null;
};

const normalizePriorityTag = (tag: string | null): PriorityTag => {
  const validTags: string[] = Object.values(PriorityTag);
  return tag && validTags.includes(tag) ? (tag as PriorityTag) : PriorityTag.GREEN;
};

// Helper to format relative time (Kept from original file as it's used in UI)
export const formatRelativeTime = (date: Date): string => {
  const now = new Date();
  const seconds = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (seconds < 60) return `omlag ${seconds} sekunder siden`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `omlag ${minutes} minutter siden`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `omlag ${hours} timer siden`;
  const days = Math.floor(hours / 24);
  return `omlag ${days} dager siden`;
};

/**
 * Triggers the remote scraping process via Supabase Edge Functions.
 */
export const triggerScraping = async (): Promise<void> => {
  console.log('Triggering scraping via Supabase Edge Function...');
  
  // This invokes the function named 'process-news' on your Supabase project.
  const { data, error } = await supabase.functions.invoke('process-news');

  if (error) {
    console.error('Scraping trigger failed:', error);
    throw new Error(`Klarte ikke starte skraping: ${error.message}`);
  }
  
  console.log('Scraping completed successfully:', data);
};

export const setNewsHandled = async (id: string, handled: boolean): Promise<Pick<NewsItem, 'handled' | 'handledAt'>> => {
  const markers = supabase.from('news_item_handling');
  if (!handled) {
    const { error } = await markers.delete().eq('news_item_id', id);
    if (error) throw error;
    return { handled: false, handledAt: null };
  }

  let { data, error } = await markers.upsert({ news_item_id: id }, { ignoreDuplicates: true }).select().maybeSingle();
  if (!error && !data) {
    // En annen på desken kan allerede ha markert saken. Behold det første tidspunktet.
    ({ data, error } = await markers.select().eq('news_item_id', id).maybeSingle());
  }
  if (error) throw error;
  return { handled: data !== null, handledAt: data?.handled_at ? Date.parse(data.handled_at) : null };
};

export const fetchNews = async (): Promise<NewsItem[]> => {
  console.log('Fetching news from Supabase...');
  
  const readItems = (columns: string) => supabase
    .from('news_items')
    .select(columns)
    .order('published_at', { ascending: false })
    .limit(100);

  let { data, error } = await readItems('*, news_item_handling(*)');
  if (error?.code === 'PGRST200') {
    // Fortsett å vise nyhetsstrømmen hvis migreringen ennå ikke er installert.
    ({ data, error } = await readItems('*'));
  }

  if (error) {
    console.error('Supabase error:', error);
    throw new Error(error.message);
  }

  if (!data) {
    return [];
  }

  // Map Supabase (snake_case) fields to App (camelCase) interfaces
  const rows = data as unknown as NewsItemRow[];

  return rows.map((item) => ({
    id: item.id?.toString() || Math.random().toString(), // Ensure ID is a string
    handled: item.id == null || item.news_item_handling === undefined
      ? null
      : item.news_item_handling !== null,
    handledAt: item.news_item_handling?.handled_at ? Date.parse(item.news_item_handling.handled_at) : null,
    title: item.title || 'Uten tittel',
    source: item.source || 'Ukjent kilde',
    // Convert database timestamp string to JS Date object
    timestamp: item.published_at ? new Date(item.published_at) : new Date(0),
    url: item.url || '#', // Fallback if URL is missing
    description: item.description || '', // Fallback if description is missing
    geminiScore: item.gemini_score ?? 0, // Default to 0 if null
    geminiReasoning: item.gemini_reasoning || 'Ingen begrunnelse tilgjengelig.',
    priorityTag: normalizePriorityTag(item.priority_tag), // Default to GREEN if null/invalid
    ai_summary: item.ai_summary || undefined, // <--- HER ER MAGIEN! Henter AI-sammendraget fra databasen ✨
  }));
};
