/* San Corvo light, what stays between two visits */
(function () {
  'use strict'; const L = window.L;
  L.store = { get: (k, d) => { try { const v = localStorage.getItem('sclite.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem('sclite.' + k, JSON.stringify(v)); } catch (e) { /* full or forbidden */ } } };
})();
