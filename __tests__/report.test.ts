import { csvCell, tandaCsv, tandaReportHtml } from '../src/domain/report';
import { base, names, setup, summary } from './helpers/setup';

describe('report', () => {
  it('csv neutralizes formulas and quotes separators', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('+5491112345678')).toBe("'+5491112345678");
    expect(csvCell('-1')).toBe("'-1");
    expect(csvCell('@x')).toBe("'@x");
    expect(csvCell('Ana, Beto')).toBe('"Ana, Beto"');
    expect(csvCell(12)).toBe('12');
  });

  it('builds csv and html with every turn and number, escaping names', async () => {
    const { repo } = await setup();
    const t = await repo.createTanda(base({ name: 'Ofi <b>' }), [{ name: '=cmd|"/c calc"!A1' }, { name: '<script>x</script>' }]);
    const x = await summary(repo, t.id, '2027-01-12');
    const csv = tandaCsv(x, 'USD');
    expect(csv.startsWith('﻿Turno,Fecha,Cobra')).toBe(true);
    expect(csv).toContain(`"'=cmd|""/c calc""!A1"`);
    expect(csv.split('\r\n')).toHaveLength(1 + 2 + 1 + 1 + 2);
    const html = tandaReportHtml(x, 'USD', 'Rosa & Co', '2027-01-12');
    expect(html).toContain('Tanda «Ofi &lt;b&gt;»');
    expect(html).toContain('&lt;script&gt;x&lt;/script&gt;');
    expect(html).not.toContain('<script>');
    expect(html).toContain('Organiza: Rosa &amp; Co');
  });
});
