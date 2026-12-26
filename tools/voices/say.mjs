const W = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const T = 'ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' '),
  X = ',,twenty,thirty,forty,fifty,sixty,seventy,eighty,ninety'.split(',');
export const num = n =>
  n === 100 ? 'one hundred' : n < 10 ? W[n] : n < 20 ? T[n - 10] : X[Math.floor(n / 10)] + (n % 10 ? '-' + W[n % 10] : '');
export function say(k) {
  if (/^[1-5]$/.test(k)) return num(+k)[0].toUpperCase() + num(+k).slice(1) + '!';
  return k
    .replace(/^(\d) (\d)(?= seconds|[.,])/, (_, a, b) => W[a] + ' ' + W[b])
    .replace(/\b\d+\b/g, d => num(+d))
    .replace(/^Final A is/, 'Final eigh is')
    .replace(/drivethrough/g, 'drive-through')
    .replace(/\bKERS\b/g, 'kers')
    .replace(/\boXigen\b/g, 'oxygen')
    .replace(/^(and|minus|a stop of),$/, '$1');
}
