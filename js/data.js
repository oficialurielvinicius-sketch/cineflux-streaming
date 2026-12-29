/**
 * CINEFLUX — Rich Curated Streaming Catalog Data
 * Includes 16 bespoke 4K movies, prestige series, and animes with full seasons/episodes,
 * Brazilian age ratings, HBO Max-style Studio Hubs, Netflix Top 10 rankings,
 * real playable open-cinema HD streams, and synchronized PT-BR / EN subtitles.
 */
window.CINEFLUX_DATA = (function () {
  // Public W3C / open-cinema HTML5 HD MP4 streams (reliable HTTP 200 playback)
  const demoStreams = [
    'https://media.w3.org/2010/05/sintel/trailer_hd.mp4',
    'https://media.w3.org/2010/05/bunny/trailer.mp4',
    'https://media.w3.org/2010/05/bunny/movie.mp4',
    'https://media.w3.org/2010/05/sintel/trailer_hd.mp4',
    'https://media.w3.org/2010/05/bunny/trailer.mp4'
  ];

  const defaultSubtitles = {
    'pt-BR': [
      { start: 1, end: 5, text: '[Música cinematográfica envolvente inicia]' },
      { start: 6, end: 11, text: 'Eles disseram que ninguém jamais cruzaria o limite sem deixar rastros.' },
      { start: 12, end: 17, text: 'Mas cada escolha tem um preço... e esta noite a conta chegou.' },
      { start: 18, end: 24, text: 'Mantenha o sinal aberto. Se perdermos a conexão agora, acabou.' },
      { start: 25, end: 32, text: '— Você tem certeza disso? Não há volta depois daquele portão.' },
      { start: 33, end: 40, text: '— Nunca houve volta. Só existe o que faremos a partir de agora.' },
      { start: 42, end: 50, text: '[Trovão distante ecoa enquanto as luzes da cidade piscam]' },
      { start: 52, end: 62, text: 'A transmissão está segura. Prepare a equipe para a segunda fase.' }
    ],
    'en-US': [
      { start: 1, end: 5, text: '[Sweeping cinematic score begins]' },
      { start: 6, end: 11, text: 'They said nobody could ever cross the threshold without leaving a trace.' },
      { start: 12, end: 17, text: 'Every choice carries a price... and tonight that debt is due.' },
      { start: 18, end: 24, text: 'Keep the channel open. If we lose the signal now, it is over.' },
      { start: 25, end: 32, text: '— Are you certain? There is no turning back beyond that gate.' },
      { start: 33, end: 40, text: '— There was never a way back. Only what we choose to do next.' },
      { start: 42, end: 50, text: '[Distant thunder rolls as the skyline flickers]' },
      { start: 52, end: 62, text: 'The feed is secure. Ready the team for phase two.' }
    ]
  };

  const profiles = [
    {
      id: 'uriel',
      name: 'Uriel',
      initial: 'U',
      tag: 'Principal · 4K VIP',
      gradient: 'linear-gradient(135deg, #e50914 0%, #7c3aed 100%)',
      isKids: false
    },
    {
      id: 'cinema-vip',
      name: 'Cinema VIP',
      initial: 'C',
      tag: 'Dolby Atmos',
      gradient: 'linear-gradient(135deg, #2563eb 0%, #9333ea 100%)',
      isKids: false
    },
    {
      id: 'convidado',
      name: 'Convidado',
      initial: 'G',
      tag: 'Padrão',
      gradient: 'linear-gradient(135deg, #0ea5e9 0%, #10b981 100%)',
      isKids: false
    },
    {
      id: 'kids',
      name: 'Kids',
      initial: '★',
      tag: 'Livre / Até 10 anos',
      gradient: 'linear-gradient(135deg, #f59e0b 0%, #ec4899 100%)',
      isKids: true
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

  const catalog = [
    {
      id: 'horizonte-zero',
      title: 'Horizonte Zero',
      country: 'EUA',
      type: 'series',
      year: 2026,
      rating: '16',
      score: 9.2,
      match: 98,
      durationLabel: '2 Temporadas',
      quality: '4K',
      badges: ['4K UHD', 'DOLBY VISION', 'DUB / LEG'],
      audio: ['Dublado', 'Legendado'],
      genres: ['Ficção Científica', 'Cyberpunk', 'Suspense'],
      hubs: ['originals', 'scifi'],
      tagline: 'Acima das nuvens, a verdade tem preço de sangue.',
      synopsis: 'Em 2089, a megacidade suspensa de Nova Aethel controla todas as memórias da população. Quando uma agente de elite descobre um arquivo apagado do próprio passado, ela inicia uma rebelião silenciosa que pode derrubar os arquitetos do céu.',
      cast: ['Elena Vance', 'Caio Monteiro', 'Kenji Sato', 'Helena Duarte'],
      director: 'Lucas Nogueira',
      poster: 'assets/posters/horizonte-zero.jpg',
      backdrop: 'assets/backdrops/hero-horizonte-zero.jpg',
      accent: 'rgba(56, 189, 248, 0.26)',
      featured: true,
      isNew: true,
      topRank: 1,
      videoUrl: demoStreams[0],
      subtitles: {
        'pt-BR': [
          { start: 1, end: 5, text: '[Chuva ácida tamborila sobre o vidro da passarela suspensa]' },
          { start: 6, end: 11, text: 'KIRA: O servidor central foi violado há exatamente três minutos.' },
          { start: 12, end: 17, text: 'Se a Diretoria achar essa gravação, ninguém na Torre Sul sobrevive.' },
          { start: 18, end: 25, text: '— Então corra. Eu seguro os drones no setor Horizonte Zero.' },
          { start: 26, end: 34, text: 'Lembre-se: nenhuma memória artificial resiste à verdade.' }
        ],
        'en-US': [
          { start: 1, end: 5, text: '[Neon rain hammers against the glass skybridge]' },
          { start: 6, end: 11, text: 'KIRA: The central core was breached exactly three minutes ago.' },
          { start: 12, end: 17, text: 'If the Directorate recovers this memory drive, nobody in Sector South walks out.' },
          { start: 18, end: 25, text: '— Then run. I will hold the drones at Horizon Zero.' },
          { start: 26, end: 34, text: 'Remember: no synthetic memory can survive the truth.' }
        ]
      },
      seasons: [
        {
          number: 1,
          episodes: [
            { number: 1, title: 'Sinal Fantasma', duration: '54 min', synopsis: 'Kira intercepta uma transmissão proibida vinda das ruínas abaixo das nuvens e questiona sua própria identidade.', thumb: 'assets/backdrops/hero-horizonte-zero.jpg', videoUrl: demoStreams[0] },
            { number: 2, title: 'Código de Vidro', duration: '49 min', synopsis: 'Uma perseguição pelos trilhos magnéticos força Kira a fazer aliança com um hacker procurado pela corporação.', thumb: 'assets/posters/horizonte-zero.jpg', videoUrl: demoStreams[1] },
            { number: 3, title: 'Setor 9', duration: '52 min', synopsis: 'Nos porões esquecidos de Nova Aethel, segredos sobre o Projeto Horizonte vêm à tona.', thumb: 'assets/backdrops/hero-horizonte-zero.jpg', videoUrl: demoStreams[3] },
            { number: 4, title: 'Apagão Total', duration: '58 min', synopsis: 'A rede neural da cidade colapsa por 12 minutos e os rebeldes tentam invadir a Câmara dos Arquitetos.', thumb: 'assets/posters/horizonte-zero.jpg', videoUrl: demoStreams[0] }
          ]
        },
        {
          number: 2,
          episodes: [
            { number: 1, title: 'Cinzas Digitais', duration: '56 min', synopsis: 'Meses após o apagão, um novo conselho implanta vigilância absoluta enquanto Kira ressurge das sombras.', thumb: 'assets/backdrops/hero-horizonte-zero.jpg', videoUrl: demoStreams[0] },
            { number: 2, title: 'O Segundo Céu', duration: '51 min', synopsis: 'Uma segunda fortaleza flutuante é detectada no radar — e guarda o criador original do sistema.', thumb: 'assets/posters/horizonte-zero.jpg', videoUrl: demoStreams[1] },
            { number: 3, title: 'Ponto de Ruptura', duration: '61 min', synopsis: 'No confronto final sobre a ponte de vidro, o destino de milhões de mentes é decidido.', thumb: 'assets/backdrops/hero-horizonte-zero.jpg', videoUrl: demoStreams[0] }
          ]
        }
      ]
    },
    {
      id: 'imperio-cinzas',
      title: 'Império de Cinzas',
      country: 'Reino Unido',
      type: 'series',
      year: 2025,
      rating: '18',
      score: 9.4,
      match: 97,
      durationLabel: '3 Temporadas',
      quality: '4K',
      badges: ['4K UHD', 'DOLBY ATMOS', 'DUB / LEG'],
      audio: ['Dublado', 'Legendado'],
      genres: ['Fantasia Épica', 'Drama', 'Guerra'],
      hubs: ['originals'],
      tagline: 'Toda coroa é forjada no fogo da traição.',
      synopsis: 'Após a queda da Fortaleza de Obsidiana, três casas nobres disputam um trono amaldiçoado enquanto um inverno vulcânico ameaça consumir os reinos do Norte. A Rainha Valéria precisa escolher entre a misericórdia e a ruína absoluta.',
      cast: ['Isabela Valmont', 'Henrique Alencar', 'Maren Lindqvist', 'Arthur Bastos'],
      director: 'Sofia Castellanos',
      poster: 'assets/posters/imperio-cinzas.jpg',
      backdrop: 'assets/backdrops/hero-imperio-cinzas.jpg',
      accent: 'rgba(245, 130, 32, 0.26)',
      featured: true,
      isNew: true,
      topRank: 2,
      videoUrl: demoStreams[1],
      subtitles: {
        'pt-BR': [
          { start: 1, end: 5, text: '[Sinos de ferro ecoam sobre as muralhas em chamas]' },
          { start: 6, end: 12, text: 'VALÉRIA: Meu pai acreditava que o aço bastava para manter a paz.' },
          { start: 13, end: 19, text: 'Ele esqueceu que o verdadeiro inimigo já jantava à nossa mesa.' },
          { start: 20, end: 27, text: 'Acendam os faróis do Norte. Hoje o Império responde com fogo.' }
        ],
        'en-US': [
          { start: 1, end: 5, text: '[Iron bells echo across the burning battlements]' },
          { start: 6, end: 12, text: 'VALERIA: My father believed cold steel was enough to keep the realm whole.' },
          { start: 13, end: 19, text: 'He forgot the deadliest enemy was already dining at our table.' },
          { start: 20, end: 27, text: 'Light the Northern beacons. Tonight the Empire answers in fire.' }
        ]
      },
      seasons: [
        {
          number: 1,
          episodes: [
            { number: 1, title: 'A Coroa de Obsidiana', duration: '62 min', synopsis: 'A morte súbita do Rei desencadeia uma noite de intrigas na corte de Valdra.', thumb: 'assets/backdrops/hero-imperio-cinzas.jpg', videoUrl: demoStreams[1] },
            { number: 2, title: 'Juramento de Sangue', duration: '57 min', synopsis: 'Valéria parte rumo às montanhas nevadas para reunir antigos aliados exilados.', thumb: 'assets/posters/imperio-cinzas.jpg', videoUrl: demoStreams[0] },
            { number: 3, title: 'Chuva de Brasas', duration: '64 min', synopsis: 'O cerco à cidadela começa sob tempestade de cinzas vulcânicas.', thumb: 'assets/backdrops/hero-imperio-cinzas.jpg', videoUrl: demoStreams[1] }
          ]
        },
        {
          number: 2,
          episodes: [
            { number: 1, title: 'Herdeiros do Inverno', duration: '59 min', synopsis: 'Um pacto secreto no Sul altera o equilíbrio das frotas imperiais.', thumb: 'assets/backdrops/hero-imperio-cinzas.jpg', videoUrl: demoStreams[1] },
            { number: 2, title: 'A Espada Partida', duration: '63 min', synopsis: 'Um duelo diante do conselho define o futuro das sete províncias.', thumb: 'assets/posters/imperio-cinzas.jpg', videoUrl: demoStreams[3] }
          ]
        },
        {
          number: 3,
          episodes: [
            { number: 1, title: 'O Último Trono', duration: '68 min', synopsis: 'Todas as bandeiras marcham para a batalha decisiva na Fortaleza Negra.', thumb: 'assets/backdrops/hero-imperio-cinzas.jpg', videoUrl: demoStreams[1] }
          ]
        }
      ]
    },
    {
      id: 'kurogane',
      title: 'Kurogane: Lâmina do Vazio',
      country: 'Japão',
      type: 'anime',
      year: 2026,
      rating: '14',
      score: 9.5,
      match: 99,
      durationLabel: '2 Temporadas',
      quality: '4K',
      badges: ['4K UHD', 'SIMULDUB', 'DUB / LEG'],
      audio: ['Dublado', 'Legendado'],
      genres: ['Anime', 'Ação', 'Fantasia Sombria'],
      hubs: ['animes', 'originals'],
      tagline: 'Sob o eclipse carmesim, apenas uma lâmina corta o destino.',
      synopsis: 'Em uma Neo-Tóquio dividida entre clãs cibernéticos e espíritos antigos, Ren Kurogane herda a katana do Vazio. Para salvar sua irmã presa entre dimensões, ele enfrenta os Sete Generais do Eclipse em batalhas de tirar o fôlego.',
      cast: ['Ren Kurogane', 'Aoi Takahashi', 'Master Raiden', 'Yuki Hoshino'],
      director: 'Haruto Sato',
      poster: 'assets/posters/kurogane.jpg',
      backdrop: 'assets/backdrops/hero-kurogane.jpg',
      accent: 'rgba(147, 51, 234, 0.3)',
      featured: true,
      isNew: true,
      topRank: 3,
      videoUrl: demoStreams[3],
      subtitles: {
        'pt-BR': [
          { start: 1, end: 5, text: '[Trovões violetas rasgam o céu sobre o templo antigo]' },
          { start: 6, end: 11, text: 'REN: Essa lâmina não foi feita para vencer guerras...' },
          { start: 12, end: 18, text: 'Ela foi forjada para encerrar o ciclo do Eclipse!' },
          { start: 19, end: 26, text: 'Arte Secreta — Corte Carmesim do Vazio!' }
        ],
        'en-US': [
          { start: 1, end: 5, text: '[Violet lightning tears across the shrine rooftop]' },
          { start: 6, end: 11, text: 'REN: This blade was never meant to win wars...' },
          { start: 12, end: 18, text: 'It was forged to sever the Eclipse forever!' },
          { start: 19, end: 26, text: 'Secret Art — Crimson Slash of the Void!' }
        ]
      },
      seasons: [
        {
          number: 1,
          episodes: [
            { number: 1, title: 'O Despertar da Katana', duration: '24 min', synopsis: 'Na noite do Eclipse de Sangue, Ren empunha a lâmina proibida pela primeira vez.', thumb: 'assets/backdrops/hero-kurogane.jpg', videoUrl: demoStreams[3] },
            { number: 2, title: 'Chuva de Pétalas Negras', duration: '24 min', synopsis: 'O primeiro General do Eclipse invade o distrito neon de Shibuya.', thumb: 'assets/posters/kurogane.jpg', videoUrl: demoStreams[1] },
            { number: 3, title: 'Eco das Sombras', duration: '25 min', synopsis: 'Ren descobre o verdadeiro preço de liberar o poder do Vazio.', thumb: 'assets/backdrops/hero-kurogane.jpg', videoUrl: demoStreams[0] },
            { number: 4, title: 'Templo do Relâmpago', duration: '26 min', synopsis: 'Um duelo épico nos telhados sob tempestade redefine o destino dos clãs.', thumb: 'assets/posters/kurogane.jpg', videoUrl: demoStreams[3] }
          ]
        },
        {
          number: 2,
          episodes: [
            { number: 1, title: 'Lua Fraturada', duration: '25 min', synopsis: 'O portal entre mundos se abre e o clã Kurogane retorna ao campo de batalha.', thumb: 'assets/backdrops/hero-kurogane.jpg', videoUrl: demoStreams[3] },
            { number: 2, title: 'Lâmina Eterna', duration: '28 min', synopsis: 'O confronto definitivo contra o Imperador do Eclipse.', thumb: 'assets/posters/kurogane.jpg', videoUrl: demoStreams[1] }
          ]
        }
      ]
    },
    {
      id: 'sombra-do-rio',
      title: 'A Sombra do Rio',
      country: 'Brasil',
      type: 'movie',
      year: 2026,
      rating: '16',
      score: 8.9,
      match: 96,
      durationLabel: '2h 14min',
      quality: '4K',
      badges: ['4K UHD', 'CINEMA NACIONAL', 'ÁUDIO ORIGINAL PT-BR'],
      audio: ['Dublado', 'Legendado'],
      genres: ['Ação', 'Policial', 'Suspense'],
      hubs: ['nacional', 'acao', 'originals'],
      tagline: 'Quando a chuva cai no Rio, ninguém está acima da lei.',
      synopsis: 'Um detetive infiltrado tem apenas uma madrugada chuvosa para desmantelar uma rede internacional que opera nas sombras do porto do Rio de Janeiro — antes que sua identidade secreta seja vendida ao maior lance.',
      cast: ['Rafael Vasconcelos', 'Camila Queiroz', 'Rodrigo Santoro', 'Bruno Gagliasso'],
      director: 'Gabriel Mendes',
      poster: 'assets/posters/sombra-do-rio.jpg',
      backdrop: 'assets/backdrops/hero-sombra-do-rio.jpg',
      accent: 'rgba(229, 9, 20, 0.28)',
      featured: true,
      isNew: true,
      topRank: 4,
      videoUrl: demoStreams[4],
      subtitles: defaultSubtitles
    },
    {
      id: 'eclipse-saturno',
      title: 'Eclipse de Saturno',
      country: 'EUA',
      type: 'movie',
      year: 2026,
      rating: '12',
      score: 9.0,
      match: 95,
      durationLabel: '2h 28min',
      quality: '4K',
      badges: ['4K UHD', 'IMAX ENHANCED', 'DUB / LEG'],
      audio: ['Dublado', 'Legendado'],
      genres: ['Ficção Científica', 'Aventura', 'Drama'],
      hubs: ['scifi', 'originals'],
      tagline: 'A 1,4 bilhão de quilômetros de casa, o silêncio fala.',
      synopsis: 'Uma astronauta brasileira lidera a missão solitária mais distante da história humana rumo aos anéis de Saturno para investigar uma anomalia gravitacional que pode salvar a atmosfera da Terra.',
      cast: ['Marina Ruy', 'Daniel Kaluuya', 'Pedro Pascal'],
      director: 'Clara Vasques',
      poster: 'assets/posters/eclipse-saturno.jpg',
      backdrop: 'assets/posters/eclipse-saturno.jpg',
      accent: 'rgba(245, 185, 66, 0.25)',
      featured: false,
      isNew: true,
      topRank: 5,
      videoUrl: demoStreams[0],
      subtitles: defaultSubtitles
    },
    {
      id: 'codigo-vermelho',
      title: 'Código Vermelho: Zurique',
      country: 'Europa',
      type: 'movie',
      year: 2026,
      rating: '16',
      score: 8.7,
      match: 94,
      durationLabel: '2h 06min',
      quality: '4K',
      badges: ['4K UHD', 'DOLBY ATMOS', 'DUB / LEG'],
      audio: ['Dublado', 'Legendado'],
      genres: ['Ação', 'Suspense', 'Crime'],
      hubs: ['acao', 'originals'],
      tagline: 'Sete segundos entre o golpe perfeito e a prisão perpétua.',
      synopsis: 'Um estrategista genial reúne cinco especialistas internacionais para invadir o cofre subterrâneo mais protegido da Suíça durante um apagão programado de 90 segundos.',
      cast: ['Matteo Rossi', 'Ana de Armas', 'Wagner Moura'],
      director: 'Ricardo Torres',
      poster: 'assets/posters/codigo-vermelho.jpg',
      backdrop: 'assets/posters/codigo-vermelho.jpg',
      accent: 'rgba(229, 9, 20, 0.26)',
      featured: false,
      isNew: true,
      topRank: 6,
      videoUrl: demoStreams[4],
      subtitles: defaultSubtitles
    },
    {
      id: 'aegis-guerras',
      title: 'Aegis: Guerras Estelares',
      country: 'Japão',
      type: 'anime',
      year: 2025,
      rating: '14',
      score: 9.1,
      match: 96,
      durationLabel: '1 Temporada',
      quality: '4K',
      badges: ['4K UHD', 'DUB / LEG'],
      audio: ['Dublado', 'Legendado'],
      genres: ['Anime', 'Ficção Científica', 'Ação'],
      hubs: ['animes', 'scifi'],
      tagline: 'Titãs de aço defendem a última colônia orbital da humanidade.',
      synopsis: 'Quando frotas autônomas cercam o anel orbital da Terra, jovens pilotos assumem o comando das unidades biomecânicas Aegis em uma guerra tática pela sobrevivência.',
      cast: ['Kenzo Mori', 'Hana Kobayashi', 'Comandante Vance'],
      director: 'Takeshi Ito',
      poster: 'assets/posters/aegis-guerras.jpg',
      backdrop: 'assets/posters/aegis-guerras.jpg',
      accent: 'rgba(59, 130, 246, 0.28)',
      featured: false,
      isNew: false,
      topRank: 7,
      videoUrl: demoStreams[0],
      subtitles: defaultSubtitles,
      seasons: [
        {
          number: 1,
          episodes: [
            { number: 1, title: 'Hangar Zero', duration: '24 min', synopsis: 'A unidade Aegis-01 é ativada emergencialmente durante o ataque surpresa.', thumb: 'assets/posters/aegis-guerras.jpg', videoUrl: demoStreams[0] },
            { number: 2, title: 'Órbita Quebrada', duration: '24 min', synopsis: 'O esquadrão enfrenta uma fragata pesada no campo de destroços.', thumb: 'assets/posters/aegis-guerras.jpg', videoUrl: demoStreams[3] },
            { number: 3, title: 'Núcleo Crítico', duration: '25 min', synopsis: 'Uma revelação sobre a origem dos pilotos divide o comando.', thumb: 'assets/posters/aegis-guerras.jpg', videoUrl: demoStreams[1] }
          ]
        }
      ]
    },
    {
      id: 'casa-404',
      title: 'Casa 404',
      country: 'Brasil',
      type: 'movie',
      year: 2025,
      rating: '18',
      score: 8.4,
      match: 91,
      durationLabel: '1h 52min',
      quality: '4K',
      badges: ['4K UHD', 'DOLBY ATMOS', 'DUB / LEG'],
      audio: ['Dublado', 'Legendado'],
      genres: ['Terror', 'Mistério', 'Suspense'],
      hubs: ['thriller'],
      tagline: 'Nunca abra a porta no fim do corredor após a meia-noite.',
      synopsis: 'Uma arquiteta contratada para restaurar uma mansão isolada descobre plantas secretas de um cômodo que não deveria existir — e percebe que as paredes mudam de lugar toda noite.',
      cast: ['Alice Braga', 'Florence Pugh', 'Bill Skarsgård'],
      director: 'Thiago Ribeiro',
      poster: 'assets/posters/casa-404.jpg',
      backdrop: 'assets/posters/casa-404.jpg',
      accent: 'rgba(16, 185, 129, 0.24)',
      featured: false,
      isNew: false,
      topRank: 8,
      videoUrl: demoStreams[3],
      subtitles: defaultSubtitles
    },
    {
      id: 'protocolo-fantasma',
      title: 'Protocolo Fantasma',
      country: 'Reino Unido',
      type: 'series',
      year: 2025,
      rating: '16',
      score: 8.8,
      match: 93,
      durationLabel: '2 Temporadas',
      quality: '4K',
      badges: ['4K UHD', 'HDR10+', 'DUB / LEG'],
      audio: ['Dublado', 'Legendado'],
      genres: ['Suspense', 'Espionagem', 'Ação'],
      hubs: ['thriller', 'acao'],
      tagline: 'Em Praga, todos os aliados têm duas faces.',
      synopsis: 'Desativado pela própria agência após uma operação fracassada na Europa Oriental, um espião veterano atravessa fronteiras para expor um dossiê capaz de derrubar três governos.',
      cast: ['Cillian Murphy', 'Rebecca Ferguson', 'Selton Mello'],
      director: 'André Klotz',
      poster: 'assets/posters/protocolo-fantasma.jpg',
      backdrop: 'assets/posters/protocolo-fantasma.jpg',
      accent: 'rgba(59, 130, 246, 0.24)',
      featured: false,
      isNew: false,
      topRank: 9,
      videoUrl: demoStreams[1],
      subtitles: defaultSubtitles,
      seasons: [
        {
          number: 1,
          episodes: [
            { number: 1, title: 'Ponte na Neblina', duration: '50 min', synopsis: 'Uma troca de informações em Praga termina em emboscada.', thumb: 'assets/posters/protocolo-fantasma.jpg', videoUrl: demoStreams[1] },
            { number: 2, title: 'Passaporte Falso', duration: '48 min', synopsis: 'Sem acesso à rede oficial, o agente busca ajuda em Viena.', thumb: 'assets/posters/protocolo-fantasma.jpg', videoUrl: demoStreams[0] }
          ]
        }
      ]
    },
    {
      id: 'velocidade-noturna',
      title: 'Velocidade Noturna',
      country: 'Japão',
      type: 'movie',
      year: 2025,
      rating: '14',
      score: 8.3,
      match: 90,
      durationLabel: '1h 58min',
      quality: '4K',
      badges: ['4K UHD', 'DOLBY ATMOS', 'DUB / LEG'],
      audio: ['Dublado', 'Legendado'],
      genres: ['Ação', 'Corrida', 'Suspense'],
      hubs: ['acao'],
      tagline: '320 km/h nos túneis molhados de Tóquio.',
      synopsis: 'Um ex-piloto de testes entra no circuito clandestino de corridas noturnas para quitar a dívida do irmão, mas acaba envolvido em uma fuga de alta octanagem contra o sindicato da cidade.',
      cast: ['Sung Kang', 'Caio Castro', 'Karen Fukuhara'],
      director: 'Kenji Watanabe',
      poster: 'assets/posters/velocidade-noturna.jpg',
      backdrop: 'assets/posters/velocidade-noturna.jpg',
      accent: 'rgba(239, 68, 68, 0.28)',
      featured: false,
      isNew: false,
      topRank: 10,
      videoUrl: demoStreams[4],
      subtitles: defaultSubtitles
    },
    {
      id: 'ultimo-silencio',
      title: 'O Último Silêncio',
      country: 'Coreia do Sul',
      type: 'series',
      year: 2026,
      rating: '16',
      score: 8.6,
      match: 92,
      durationLabel: '1 Temporada',
      quality: '4K',
      badges: ['4K UHD', 'DUB / LEG'],
      audio: ['Dublado', 'Legendado'],
      genres: ['Terror', 'Mistério', 'Ficção Científica'],
      hubs: ['thriller', 'originals'],
      tagline: 'Na floresta de Pinheiros Negros, a neblina guarda memórias.',
      synopsis: 'Quando todos os relógios de uma cidadezinha param simultaneamente às 03h17, uma jovem jornalista descobre luzes estranhas entre as árvores que conectam desaparecimentos de décadas atrás.',
      cast: ['Sadie Sink', 'Anya Taylor-Joy', 'Gabriel Leone'],
      director: 'Mariana Costa',
      poster: 'assets/posters/ultimo-silencio.jpg',
      backdrop: 'assets/posters/ultimo-silencio.jpg',
      accent: 'rgba(20, 184, 166, 0.25)',
      featured: false,
      isNew: true,
      topRank: null,
      videoUrl: demoStreams[3],
      subtitles: defaultSubtitles,
      seasons: [
        {
          number: 1,
          episodes: [
            { number: 1, title: '03h17', duration: '51 min', synopsis: 'A neblina desce sobre o vale e a primeira luz surge na mata.', thumb: 'assets/posters/ultimo-silencio.jpg', videoUrl: demoStreams[3] },
            { number: 2, title: 'A Lanterna de Cobre', duration: '49 min', synopsis: 'Um diário de 1984 revela que o fenômeno já aconteceu antes.', thumb: 'assets/posters/ultimo-silencio.jpg', videoUrl: demoStreams[1] },
            { number: 3, title: 'Além da Linha das Árvores', duration: '55 min', synopsis: 'A expedição noturna cruza o perímetro proibido.', thumb: 'assets/posters/ultimo-silencio.jpg', videoUrl: demoStreams[0] }
          ]
        }
      ]
    },
    {
      id: 'sertao-de-fogo',
      title: 'Sertão de Fogo',
      country: 'Brasil',
      type: 'series',
      year: 2025,
      rating: '16',
      score: 9.1,
      match: 95,
      durationLabel: '2 Temporadas',
      quality: '4K',
      badges: ['4K UHD', 'CINEMA NACIONAL', 'ÁUDIO ORIGINAL PT-BR'],
      audio: ['Dublado', 'Legendado'],
      genres: ['Drama', 'Crime', 'Ação'],
      hubs: ['nacional', 'originals'],
      tagline: 'Sob o sol implacável, justiça e vingança têm o mesmo rosto.',
      synopsis: 'Em uma cidade esquecida no coração dos cânions nordestinos, a descoberta de uma reserva mineral coloca uma família de vaqueiros em rota de colisão com um império corrupto.',
      cast: ['Irandhir Santos', 'Maeve Jinkings', 'Jesuíta Barbosa'],
      director: 'Kleber Mendonça',
      poster: 'assets/posters/sertao-de-fogo.jpg',
      backdrop: 'assets/posters/sertao-de-fogo.jpg',
      accent: 'rgba(234, 88, 12, 0.28)',
      featured: false,
      isNew: false,
      topRank: null,
      videoUrl: demoStreams[4],
      subtitles: defaultSubtitles,
      seasons: [
        {
          number: 1,
          episodes: [
            { number: 1, title: 'Terra Vermelha', duration: '55 min', synopsis: 'A chegada dos engenheiros quebra décadas de paz no vale.', thumb: 'assets/posters/sertao-de-fogo.jpg', videoUrl: demoStreams[4] },
            { number: 2, title: 'Poeira e Pólvora', duration: '53 min', synopsis: 'Antigas rivalidades ressurgem sob o céu escarlate.', thumb: 'assets/posters/sertao-de-fogo.jpg', videoUrl: demoStreams[1] }
          ]
        }
      ]
    },
    {
      id: 'mente-fragmentada',
      title: 'Mente Fragmentada',
      country: 'EUA',
      type: 'movie',
      year: 2024,
      rating: '16',
      score: 8.8,
      match: 94,
      durationLabel: '2h 09min',
      quality: 'HD',
      badges: ['FULL HD', 'DOLBY 5.1', 'DUB / LEG'],
      audio: ['Dublado', 'Legendado'],
      genres: ['Suspense', 'Ficção Científica', 'Mistério'],
      hubs: ['thriller', 'scifi'],
      tagline: 'Se suas lembranças forem um labirinto, como encontrar a saída?',
      synopsis: 'Um neurocientista que testa terapias de reconstrução cognitiva acorda em uma versão invertida da própria cidade, onde cada reflexo no espelho revela uma vida diferente.',
      cast: ['Jake Gyllenhaal', 'Zendaya', 'Oscar Isaac'],
      director: 'Denis Laurent',
      poster: 'assets/posters/mente-fragmentada.jpg',
      backdrop: 'assets/posters/mente-fragmentada.jpg',
      accent: 'rgba(124, 58, 237, 0.28)',
      featured: false,
      isNew: false,
      topRank: null,
      videoUrl: demoStreams[0],
      subtitles: defaultSubtitles
    },
    {
      id: 'cronicas-aethel',
      title: 'Crônicas de Aethel',
      country: 'Japão',
      type: 'anime',
      year: 2026,
      rating: '10',
      score: 9.0,
      match: 96,
      durationLabel: '2 Temporadas',
      quality: '4K',
      badges: ['4K UHD', 'DUB / LEG', 'FAMÍLIA'],
      audio: ['Dublado', 'Legendado'],
      genres: ['Anime', 'Fantasia', 'Aventura'],
      hubs: ['animes'],
      tagline: 'Além das nuvens existem ilhas que guardam magia antiga.',
      synopsis: 'Acompanhada por uma raposa celestial luminosa, a jovem aprendiz Lyra embarca em uma jornada pelas ilhas flutuantes de Aethel para restaurar os ventos que mantêm o reino no céu.',
      cast: ['Lyra', 'Kitsune Sol', 'Mestre Orion'],
      director: 'Makoto Aoyama',
      poster: 'assets/posters/cronicas-aethel.jpg',
      backdrop: 'assets/posters/cronicas-aethel.jpg',
      accent: 'rgba(56, 189, 248, 0.25)',
      featured: false,
      isNew: true,
      topRank: null,
      videoUrl: demoStreams[2],
      subtitles: defaultSubtitles,
      seasons: [
        {
          number: 1,
          episodes: [
            { number: 1, title: 'As Cascatas do Céu', duration: '24 min', synopsis: 'Lyra encontra o mapa das sete ilhas suspensas.', thumb: 'assets/posters/cronicas-aethel.jpg', videoUrl: demoStreams[2] },
            { number: 2, title: 'O Pacto da Raposa', duration: '24 min', synopsis: 'A primeira tempestade testa a magia recém-despertada.', thumb: 'assets/posters/cronicas-aethel.jpg', videoUrl: demoStreams[1] }
          ]
        }
      ]
    },
    {
      id: 'mapa-estrelas',
      title: 'O Mapa das Estrelas',
      country: 'Brasil',
      type: 'movie',
      year: 2026,
      rating: 'L',
      score: 8.9,
      match: 95,
      durationLabel: '1h 44min',
      quality: '4K',
      badges: ['4K UHD', 'FAMÍLIA', 'DUB / LEG'],
      audio: ['Dublado', 'Legendado'],
      genres: ['Animação', 'Aventura', 'Família'],
      hubs: ['originals'],
      tagline: 'Todo grande sonho começa com uma bússola apontada para o céu.',
      synopsis: 'Com um astrolábio dourado herdado do avô, o pequeno Léo constrói um dirigível mágico e navega por mares de nuvens luminosas para devolver uma estrela perdida à sua constelação.',
      cast: ['Vozes de: Maísa', 'Lázaro Ramos', 'Taís Araújo'],
      director: 'Beatriz Lins',
      poster: 'assets/posters/mapa-estrelas.jpg',
      backdrop: 'assets/posters/mapa-estrelas.jpg',
      accent: 'rgba(245, 185, 66, 0.26)',
      featured: false,
      isNew: true,
      topRank: null,
      videoUrl: demoStreams[2],
      subtitles: defaultSubtitles
    },
    {
      id: 'guardioes-floresta',
      title: 'Guardiões da Floresta',
      country: 'Brasil',
      type: 'movie',
      year: 2025,
      rating: 'L',
      score: 8.5,
      match: 92,
      durationLabel: '1h 36min',
      quality: '4K',
      badges: ['4K UHD', 'CINEMA NACIONAL', 'FAMÍLIA'],
      audio: ['Dublado', 'Legendado'],
      genres: ['Animação', 'Comédia', 'Família'],
      hubs: ['nacional'],
      tagline: 'A maior aventura da Amazônia tem tamanho de bolso.',
      synopsis: 'Um mico-leão-dourado corajoso, uma arara-azul estrategista e uma ariranha brincalhona unem forças para proteger a nascente mágica da floresta em uma comédia cheia de música e coração.',
      cast: ['Vozes de: Paulo Vieira', 'Tatá Werneck', 'Fábio Porchat'],
      director: 'Alê Abreu',
      poster: 'assets/posters/guardioes-floresta.jpg',
      backdrop: 'assets/posters/guardioes-floresta.jpg',
      accent: 'rgba(34, 197, 94, 0.26)',
      featured: false,
      isNew: false,
      topRank: null,
      videoUrl: demoStreams[2],
      subtitles: defaultSubtitles
    }
  ];

  const notifications = [
    {
      id: 'n1',
      itemId: 'horizonte-zero',
      tag: 'NOVA TEMPORADA',
      title: 'Horizonte Zero — Temporada 2 disponível',
      desc: 'Todos os episódios já estão liberados em 4K UHD Dublado e Legendado.'
    },
    {
      id: 'n2',
      itemId: 'kurogane',
      tag: 'SIMULDUB HOJE',
      title: 'Kurogane: Lâmina do Vazio — Novo Episódio',
      desc: 'O arco da Lua Fraturada chegou com áudio PT-BR simultâneo.'
    },
    {
      id: 'n3',
      itemId: 'sombra-do-rio',
      tag: 'ESTREIA EXCLUSIVA',
      title: 'A Sombra do Rio em 4K Dolby Vision',
      desc: 'O thriller policial brasileiro mais aguardado do ano.'
    }
  ];

  // Realistic initial Continue Watching items for the default profile
  const initialHistory = {
    'horizonte-zero': { id: 'horizonte-zero', time: 42, duration: 120, percent: 38, seasonNum: 1, episodeNum: 2, updatedAt: Date.now() - 3600000 },
    'imperio-cinzas': { id: 'imperio-cinzas', time: 76, duration: 120, percent: 64, seasonNum: 1, episodeNum: 1, updatedAt: Date.now() - 7200000 },
    'sombra-do-rio': { id: 'sombra-do-rio', time: 28, duration: 120, percent: 24, seasonNum: 1, episodeNum: 1, updatedAt: Date.now() - 10800000 }
  };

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
