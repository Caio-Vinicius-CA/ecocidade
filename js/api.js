/**
 * EcoCidade — api.js
 * Integrações com APIs externas:
 *  • Pexels (imagens das espécies)
 *  • OpenWeather (clima atual e previsão)
 */

'use strict';

const API_CONFIG = {
  PEXELS_KEY:  'YOUR_PEXELS_API_KEY',      // Troque pela sua chave Pexels
  OWM_KEY:     'YOUR_OPENWEATHER_API_KEY', // Troque pela sua chave OpenWeatherMap
  OWM_BASE:    'https://api.openweathermap.org/data/2.5',
  PEXELS_BASE: 'https://api.pexels.com/v1',
};

const imageCache   = new Map();
const weatherCache = { data: null, timestamp: 0 };
const WEATHER_TTL  = 10 * 60 * 1000;

// ── Pexels ───────────────────────────────────

async function fetchPexelsImage(query) {
  if (!query) return null;
  const cacheKey = query.toLowerCase().trim();
  if (imageCache.has(cacheKey)) return imageCache.get(cacheKey);
  if (!API_CONFIG.PEXELS_KEY || API_CONFIG.PEXELS_KEY === 'YOUR_PEXELS_API_KEY') return null;

  try {
    const url = `${API_CONFIG.PEXELS_BASE}/search?query=${encodeURIComponent(query)}&per_page=3&orientation=landscape`;
    const res = await fetch(url, { headers: { Authorization: API_CONFIG.PEXELS_KEY } });
    if (!res.ok) throw new Error(`Pexels ${res.status}`);
    const data = await res.json();
    const imgUrl = data.photos?.[0]?.src?.medium ?? null;
    imageCache.set(cacheKey, imgUrl);
    return imgUrl;
  } catch (err) {
    console.warn('[Pexels] Falha:', err.message);
    imageCache.set(cacheKey, null);
    return null;
  }
}

async function enrichEspeciesWithImages(especies) {
  const results = await Promise.allSettled(
    especies.map(e => fetchPexelsImage(e.pexels_query))
  );
  return especies.map((especie, i) => ({
    ...especie,
    pexelsImg: results[i].status === 'fulfilled' ? results[i].value : null,
  }));
}

// ── OpenWeather ──────────────────────────────

async function fetchWeather(city = 'Recife', lang = 'pt_br') {
  if (!API_CONFIG.OWM_KEY || API_CONFIG.OWM_KEY === 'YOUR_OPENWEATHER_API_KEY') {
    return getMockWeather();
  }
  if (weatherCache.data && Date.now() - weatherCache.timestamp < WEATHER_TTL) {
    return weatherCache.data;
  }
  try {
    const currentRes = await fetch(
      `${API_CONFIG.OWM_BASE}/weather?q=${encodeURIComponent(city)}&appid=${API_CONFIG.OWM_KEY}&units=metric&lang=${lang}`
    );
    if (!currentRes.ok) throw new Error(`OWM ${currentRes.status}`);
    const current = await currentRes.json();

    const forecastRes = await fetch(
      `${API_CONFIG.OWM_BASE}/forecast?q=${encodeURIComponent(city)}&appid=${API_CONFIG.OWM_KEY}&units=metric&lang=${lang}&cnt=8`
    );
    if (!forecastRes.ok) throw new Error(`OWM forecast ${forecastRes.status}`);
    const forecast = await forecastRes.json();

    const rainExpected = forecast.list.some(
      item => item.weather?.[0]?.main === 'Rain' || item.pop > 0.4
    );

    const weatherData = {
      city:        current.name,
      temp:        Math.round(current.main.temp),
      feels:       Math.round(current.main.feels_like),
      humidity:    current.main.humidity,
      description: current.weather[0].description,
      icon:        current.weather[0].icon,
      windSpeed:   Math.round((current.wind?.speed ?? 0) * 3.6),
      rainExpected,
      rainProb:    forecast.list[0]?.pop ? Math.round(forecast.list[0].pop * 100) : 0,
      source:      'api',
    };
    weatherCache.data      = weatherData;
    weatherCache.timestamp = Date.now();
    return weatherData;
  } catch (err) {
    console.warn('[OpenWeather] Falha:', err.message);
    return getMockWeather();
  }
}

function getMockWeather() {
  const hour  = new Date().getHours();
  const isHot = hour >= 11 && hour <= 16;
  return {
    city:        'Recife',
    temp:        isHot ? 32 : 27,
    feels:       isHot ? 36 : 29,
    humidity:    isHot ? 68 : 78,
    description: isHot ? 'céu limpo' : 'parcialmente nublado',
    icon:        isHot ? '01d' : '02d',
    windSpeed:   14,
    rainExpected: !isHot,
    rainProb:    isHot ? 5 : 55,
    source:      'mock',
  };
}

function getWeatherIconUrl(icon) {
  return `https://openweathermap.org/img/wn/${icon}@2x.png`;
}

window.EcoAPI = {
  fetchPexelsImage,
  enrichEspeciesWithImages,
  fetchWeather,
  getWeatherIconUrl,
  getMockWeather,
};