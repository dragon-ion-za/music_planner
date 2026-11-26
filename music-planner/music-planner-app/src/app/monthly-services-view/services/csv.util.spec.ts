import { encodeCsv, parseCsv } from './csv.util';

describe('csv.util', () => {
  describe('parseCsv', () => {
    it('parses a fixed CSV string into the expected rows', () => {
      const csv = 'a,b,c\r\n1,2,3\r\nx,,z';
      expect(parseCsv(csv)).toEqual([
        ['a', 'b', 'c'],
        ['1', '2', '3'],
        ['x', '', 'z'],
      ]);
    });

    it('parses quoted fields with commas, escaped quotes and line breaks', () => {
      const csv = '"a,b","say ""hi""","line1\r\nline2"\r\nplain,x,y';
      expect(parseCsv(csv)).toEqual([
        ['a,b', 'say "hi"', 'line1\r\nline2'],
        ['plain', 'x', 'y'],
      ]);
    });

    it('ignores a single trailing line break', () => {
      expect(parseCsv('a,b\r\n')).toEqual([['a', 'b']]);
    });
  });

  describe('encodeCsv', () => {
    it('does not quote plain fields', () => {
      expect(encodeCsv([['abc', '123', '']])).toBe('abc,123,');
    });

    it('quotes fields containing a comma', () => {
      expect(encodeCsv([['a,b']])).toBe('"a,b"');
    });

    it('quotes fields containing a quote and doubles the quote', () => {
      expect(encodeCsv([['say "hi"']])).toBe('"say ""hi"""');
    });

    it('quotes fields containing line breaks', () => {
      expect(encodeCsv([['a\nb', 'c\rd']])).toBe('"a\nb","c\rd"');
    });

    it('separates lines with CRLF', () => {
      expect(encodeCsv([['a', 'b'], ['c', 'd']])).toBe('a,b\r\nc,d');
    });
  });
});
