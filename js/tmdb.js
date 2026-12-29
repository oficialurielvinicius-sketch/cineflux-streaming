/**
 * CINEFLUX — Optional Live TMDB v3 API Integration
 * Allows users to optionally connect their free TMDB API key in Settings
 * to expand the curated local catalog with thousands of real-time movies & TV shows.
 */
window.CineFluxTMDB = (function () {
  const BASE = 'https://api.themoviedb.org/3';
  const IMG_POSTER = 'https://image.tmdb.org/t/p/w500';
  const IMG_BACKDROP = 'https://image.tmdb.org/t/p/original';

  const GENRE_MAP = {
    28: 'Ação',
    12: 'Aventura',
    16: 'Animação',
    35: 'Comédia',
    80: 'Crime',
    99: 'Documentário',
    18: 'Drama',
    10751: 'Família',
    14: 'Fantasia',
    36: 'História',
    27: 'Terror',
    10402: 'Música',
    9648: 'Mistério',
    10749: 'Romance',
    878: 'Ficção Científica',
    53: 'Suspense',
    10752: 'Guerra',
    37: 'Faroeste',
    10759: 'Ação & Aventura',
    10765: 'Sci-Fi & Fantasia',
    10768: 'Guerra & Política'
  };

  function mapItem(raw, mediaType, idx) {
    const isTV = mediaType === 'tv' || !!raw.first_air_date;
    const isAnime = (raw.genre_ids || []).includes(16) && (raw.original_language === 'ja');
    const type = isAnime ? 'anime' : isTV ? 'series' : 'movie';
    const release = raw.release_date || raw.first_air_date || '2025-01-01';
    const year = parseInt(release.slice(0, 4), 10) || 2025;
    const genres = (raw.genre_ids || []).map((g) => GENRE_MAP[g]).filter(Boolean);
    if (!genres.length) genres.push(isTV ? 'Drama' : 'Ação');

    const score = raw.vote_average ? Number(raw.vote_average.toFixed(1)) : 8.2;
    const match = Math.min(99, Math.max(82, Math.round(score * 10 + 4)));
    const rating = raw.adult ? '18' : genres.includes('Família') || genres.includes('Animação') ? 'L' : genres.includes('Terror') ? '16' : '14';

    const hubs = [];
    if (isAnime) hubs.push('animes');
    if (genres.some((g) => g.includes('Ficção') || g.includes('Sci-Fi'))) hubs.push('scifi');
    if (genres.some((g) => g.includes('Terror') || g.includes('Suspense') || g.includes('Mistério'))) hubs.push('thriller');
    if (genres.some((g) => g.includes('Ação'))) hubs.push('acao');
    if (raw.original_language === 'pt') hubs.push('nacional');
    if (!hubs.length) hubs.push('originals');

    const poster = raw.poster_path ? IMG_POSTER + raw.poster_path : 'assets/posters/horizonte-zero.jpg';
    const backdrop = raw.backdrop_path ? IMG_BACKDROP + raw.backdrop_path : poster;

    const item = {
      id: `tmdb-${type}-${raw.id}`,
      tmdbId: raw.id,
      title: raw.title || raw.name || 'Sem Título',
      originalTitle: raw.original_title || raw.original_name || '',
      type,
      year,
      rating,
      score,
      match,
      duration: isTV ? '1 Temporada' : `${105 + ((raw.id || idx) % 45)} min`,
      durationLabel: isTV ? '1 Temporada' : `${Math.floor((105 + ((raw.id || idx) % 45)) / 60)}h ${(105 + ((raw.id || idx) % 45)) % 60}min`,
      quality: score >= 7.5 ? '4K' : 'HD',
      badges: score >= 7.5 ? ['4K UHD', 'DOLBY VISION', 'DUB / LEG'] : ['FULL HD', 'DUB / LEG'],
      audio: ['Dublado', 'Legendado'],
      genres: genres.slice(0, 3),
      hubs,
      tagline: 'Em destaque no catálogo global TMDB',
      synopsis: raw.overview && raw.overview.trim().length > 10
        ? raw.overview
        : 'Produção em alta no catálogo mundial com áudio dublado em português e legendas sincronizadas em 4K UHD.',
      cast: ['Elenco Internacional', 'Direção Premiada'],
      director: 'Produção TMDB',
      poster,
      backdrop,
      accent: idx % 2 === 0 ? '#E50914' : '#7C3AED',
      featured: idx < 4,
      isNew: year >= 2025,
      topRank: idx < 10 ? idx + 1 : null,
      videoUrl: window.CINEFLUX_DATA.demoStreams[idx % window.CINEFLUX_DATA.demoStreams.length],
      subtitles: window.CINEFLUX_DATA.defaultSubtitles
    };

    if (isTV) {
      item.seasons = [
        {
          number: 1,
          episodes: [1, 2, 3, 4, 5, 6].map((epNum) => ({
            number: epNum,
            title: `Episódio ${epNum}`,
            duration: '46 min',
            durationSec: 2760,
            synopsis: `Episódio ${epNum} de ${item.title}. A trama se intensifica revelando novos segredos e reviravoltas decisivas.`,
            thumb: backdrop,
            videoUrl: item.videoUrl
          }))
        }
      ];
    }

    return item;
  }

  async function fetchCatalog(apiKey) {
    const key = (apiKey || '').trim();
    if (!key) throw new Error('Chave API vazia.');

    const endpoints = [
      `${BASE}/trending/all/week?api_key=${encodeURIComponent(key)}&language=pt-BR`,
      `${BASE}/movie/popular?api_key=${encodeURIComponent(key)}&language=pt-BR&page=1`,
      `${BASE}/tv/popular?api_key=${encodeURIComponent(key)}&language=pt-BR&page=1`,
      `${BASE}/discover/tv?api_key=${encodeURIComponent(key)}&language=pt-BR&with_genres=16&with_original_language=ja&sort_by=popularity.desc`
    ];

    const responses = await Promise.all(endpoints.map((url) => fetch(url)));
    if (!responses[0].ok) {
      throw new Error('Chave TMDB inválida ou limite excedido.');
    }

    const [trendingData, moviesData, tvData, animeData] = await Promise.all(responses.map((r) => r.json()));

    const seen = new Set();
    const merged = [];

    const addList = (results, forcedType) => {
      (results || []).forEach((raw) => {
        if (!raw.poster_path) return;
        const mType = forcedType || raw.media_type || (raw.first_air_date ? 'tv' : 'movie');
        const uid = `${mType}-${raw.id}`;
        if (seen.has(uid)) return;
        seen.add(uid);
        merged.push(mapItem(raw, mType, merged.length));
      });
    };

    addList((trendingData.results || []).slice(0, 12));
    addList((moviesData.results || []).slice(0, 14), 'movie');
    addList((tvData.results || []).slice(0, 14), 'tv');
    addList((animeData.results || []).slice(0, 10), 'tv');

    return merged;
  }

  return { fetchCatalog };
})();
