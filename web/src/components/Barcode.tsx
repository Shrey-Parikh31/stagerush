// Code 39, a real barcode a door scanner can read. Ticket codes only use 0 to 9 and A to F.
const bars: Record<string, string> = { 0: 'nnnwwnwnn', 1: 'wnnwnnnnw', 2: 'nnwwnnnnw', 3: 'wnwwnnnnn', 4: 'nnnwwnnnw', 5: 'wnnwwnnnn', 6: 'nnwwwnnnn', 7: 'nnnwnnwnw', 8: 'wnnwnnwnn', 9: 'nnwwnnwnn', A: 'wnnnnwnnw', B: 'nnwnnwnnw', C: 'wnwnnwnnn', D: 'nnnnwwnnw', E: 'wnnnwwnnn', F: 'nnwnwwnnn', '*': 'nwnnwnwnn' };

export function Barcode({ code }: { code: string }) {
  let x = 10, path = '';
  for (const letter of `*${code}*`) {
    [...bars[letter]].forEach((size, i) => {
      const w = size === 'w' ? 3 : 1;
      if (i % 2 === 0) path += `M${x} 0h${w}v40h-${w}z`; // every second stripe is a gap
      x += w;
    });
    x += 1;
  }
  return <svg viewBox={`0 0 ${x + 9} 40`} preserveAspectRatio="none" shapeRendering="crispEdges" role="img" aria-label={`Barcode for ticket ${code}`}><path d={path} /></svg>;
}
