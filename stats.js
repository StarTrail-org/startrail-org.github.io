// Live GitHub stats for the project cards and the hero totals.
// One call lists every org repo (stars, forks); one call per project lists its contributors.
// Results are cached in localStorage for 30 minutes to stay well inside the
// unauthenticated GitHub API limit (60 requests per hour per visitor).
// If the API is unreachable, the numbers already in the HTML stay as they are.
(function () {
  var ORG = 'StarTrail-org';
  var API = 'https://api.github.com';
  var CACHE_KEY = 'startrail-gh-stats-v1';
  var TTL = 30 * 60 * 1000;
  var MAX_AVATARS = 5;

  var cards = Array.prototype.slice.call(document.querySelectorAll('[data-repo]'));
  // Pages without project cards (About) still show the org-wide totals in the header.
  var PROJECTS = ['LEANN', 'PixelRAG', 'DRPixel', 'StreamEmbed', 'RAG-DS-Serve'];
  var repos = cards.length ? cards.map(function (c) { return c.getAttribute('data-repo'); }) : PROJECTS;

  function fmt(n) {
    if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
    return String(n);
  }

  function getJSON(url) {
    return fetch(url, { headers: { Accept: 'application/vnd.github+json' } }).then(function (r) {
      if (!r.ok) throw new Error(r.status + ' ' + url);
      return r.json().then(function (body) { return { body: body, link: r.headers.get('Link') || '' }; });
    });
  }

  function contributors(repo) {
    var all = [];
    function page(n) {
      return getJSON(API + '/repos/' + ORG + '/' + repo + '/contributors?per_page=100&page=' + n).then(function (res) {
        all = all.concat(res.body || []);
        if (/rel="next"/.test(res.link) && n < 5) return page(n + 1);
        return all;
      });
    }
    return page(1).then(function (list) {
      return list.map(function (u) { return { login: u.login, avatar: u.avatar_url, url: u.html_url }; });
    });
  }

  function fetchAll() {
    return getJSON(API + '/orgs/' + ORG + '/repos?per_page=100').then(function (res) {
      var byName = {};
      res.body.forEach(function (r) { byName[r.name] = { stars: r.stargazers_count, forks: r.forks_count }; });
      return Promise.all(repos.map(function (name) {
        return contributors(name).catch(function () { return null; }).then(function (list) {
          var d = byName[name] || {};
          d.contributors = list;
          return [name, d];
        });
      }));
    }).then(function (pairs) {
      var data = {};
      pairs.forEach(function (p) { data[p[0]] = p[1]; });
      return data;
    });
  }

  function animate(el, target) {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.textContent = fmt(target);
      return;
    }
    var start = performance.now(), dur = 1100;
    function step(now) {
      var t = Math.min(1, (now - start) / dur);
      var eased = 1 - Math.pow(1 - t, 3);
      el.textContent = fmt(Math.round(target * eased));
      if (t < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  function render(data, live) {
    var totals = { stars: 0, forks: 0, projects: repos.length };
    var people = {};
    var haveAllPeople = true;

    repos.forEach(function (name) {
      var d = data[name];
      if (!d) { haveAllPeople = false; return; }
      if (typeof d.stars === 'number') totals.stars += d.stars;
      if (typeof d.forks === 'number') totals.forks += d.forks;
      if (d.contributors) d.contributors.forEach(function (u) { people[u.login] = true; });
      else haveAllPeople = false;
    });

    cards.forEach(function (card) {
      var d = data[card.getAttribute('data-repo')];
      if (!d) return;
      if (typeof d.stars === 'number') {
        card.querySelector('[data-stat="stars"]').textContent = fmt(d.stars);
      }
      if (typeof d.forks === 'number') {
        card.querySelector('[data-stat="forks"]').textContent = fmt(d.forks);
      }
      if (d.contributors) {
        card.querySelector('[data-stat="contributors"]').textContent = fmt(d.contributors.length);
        var box = card.querySelector('.avatars');
        box.innerHTML = '';
        d.contributors.slice(0, MAX_AVATARS).forEach(function (u) {
          var img = document.createElement('img');
          img.src = u.avatar + (u.avatar.indexOf('?') < 0 ? '?' : '&') + 's=48';
          img.alt = u.login;
          img.title = u.login;
          img.loading = 'lazy';
          box.appendChild(img);
        });
      }
    });

    if (haveAllPeople) totals.contributors = Object.keys(people).length;

    Object.keys(totals).forEach(function (key) {
      document.querySelectorAll('[data-total="' + key + '"]').forEach(function (el) {
        if (el.closest('.stats')) animate(el, totals[key]);
        else el.textContent = fmt(totals[key]);
      });
    });

    var label = document.getElementById('live-label');
    if (label) label.textContent = live ? 'Live from GitHub' : 'GitHub stats (cached)';
    var pill = document.querySelector('.live');
    if (pill) pill.classList.toggle('stale', !live);
  }

  var cached = null;
  try { cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); } catch (e) {}

  if (cached && Date.now() - cached.time < TTL) {
    render(cached.data, true);
    return;
  }

  fetchAll().then(function (data) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ time: Date.now(), data: data })); } catch (e) {}
    render(data, true);
  }).catch(function () {
    if (cached) {
      render(cached.data, false);
    } else {
      var label = document.getElementById('live-label');
      if (label) label.textContent = 'GitHub stats (snapshot)';
      var live = document.querySelector('.live');
      if (live) live.classList.add('stale');
    }
  });
})();
