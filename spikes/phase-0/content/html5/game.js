// Module script + fetch + localStorage: the three things an opaque origin usually breaks.
const cfg = await (await fetch('./level.json')).json();
const c = document.getElementById('c').getContext('2d'); c.fillStyle = cfg.color; c.fillRect(20, 20, 100, 100);
const slot = (await famnet.load('slot1')) || { score: 0 };
slot.score++; await famnet.save('slot1', slot);
localStorage.setItem('plays', +(localStorage.getItem('plays') || 0) + 1);
let big = 'accepted'; try { await famnet.save('big', 'x'.repeat(300000)); } catch { big = 'rejected'; }
document.getElementById('out').textContent = JSON.stringify({ score: slot.score, plays: localStorage.plays, big });
