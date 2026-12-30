/**
 * CINEFLUX — Core Streaming Configuration & Empty Catalog Ready for Owner Uploads
 * Demo titles removed so the owner can build 100% of the Movies, Series & Animes catalog.
 */
window.CINEFLUX_DATA = (function () {
  // Optional fallback preview stream if a title is saved without a video link yet
  const demoStreams = [
    'https://media.w3.org/2010/05/sintel/trailer_hd.mp4'
  ];

  const defaultSubtitles = {
    'pt-BR': [],
    'en-US': []
  };

  const profiles = [
    {
      id: 'principal',
      name: 'Visitante',
      initial: 'V',
      tag: 'Principal · 4K VIP',
      gradient: 'linear-gradient(135deg, #e50914 0%, #7c3aed 100%)',
      isKids: false
    }
  ];

  // HBO Max-inspired Glowing Brand / Universe Hubs
  const hubs = [
    {
      id: 'originals',
      name: 'CINEFLUX',
      sub: 'Originais Exclusivos',
      glow: 'rgba(229, 9, 20, 0.52)',
      glowSoft: 'rgba(229, 9, 20, 0.25)',
      border: 'rgba(255, 78, 88, 0.7)'
    },
    {
      id: 'scifi',
      name: 'MAX SCI-FI',
      sub: 'Futuros & Galáxias',
      glow: 'rgba(56, 189, 248, 0.5)',
      glowSoft: 'rgba(56, 189, 248, 0.22)',
      border: 'rgba(56, 189, 248, 0.65)'
    },
    {
      id: 'thriller',
      name: 'DARK NOIR',
      sub: 'Terror & Mistério',
      glow: 'rgba(16, 185, 129, 0.48)',
      glowSoft: 'rgba(16, 185, 129, 0.2)',
      border: 'rgba(52, 211, 153, 0.6)'
    },
    {
      id: 'animes',
      name: 'ANIME ZONE',
      sub: 'Dublados & Simuldub',
      glow: 'rgba(168, 85, 247, 0.55)',
      glowSoft: 'rgba(168, 85, 247, 0.25)',
      border: 'rgba(192, 132, 252, 0.7)'
    },
    {
      id: 'acao',
      name: 'AÇÃO EXTREMA',
      sub: 'Adrenalina Pura',
      glow: 'rgba(249, 115, 22, 0.52)',
      glowSoft: 'rgba(249, 115, 22, 0.22)',
      border: 'rgba(251, 146, 60, 0.7)'
    },
    {
      id: 'nacional',
      name: 'BRASIL PLAY',
      sub: 'Cinema Nacional',
      glow: 'rgba(234, 179, 8, 0.5)',
      glowSoft: 'rgba(234, 179, 8, 0.2)',
      border: 'rgba(250, 204, 21, 0.65)'
    }
  ];

  // Clean catalog — 0 demo titles, ready for 100% owner-uploaded movies, series & animes
  const catalog = [];

  const notifications = [];

  const initialHistory = {};

  return {
    demoStreams,
    defaultSubtitles,
    profiles,
    hubs,
    catalog,
    notifications,
    initialHistory
  };
})();
