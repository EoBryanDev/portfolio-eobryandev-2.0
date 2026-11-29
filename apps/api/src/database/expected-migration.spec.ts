import { EXPECTED_MIGRATION } from './expected-migration';
import { MIGRATIONS } from './migrations';

describe('EXPECTED_MIGRATION', () => {
  it('is the newest migration of the static list (bump it with every new migration)', () => {
    const names = Object.keys(MIGRATIONS).sort();

    expect(EXPECTED_MIGRATION).toBe(names[names.length - 1]);
  });

  it('every migration has up and down and a sortable NNNN-name', () => {
    for (const [name, migration] of Object.entries(MIGRATIONS)) {
      expect(name).toMatch(/^[0-9]{4}-[a-z0-9-]+$/);
      expect(typeof migration.up).toBe('function');
      expect(typeof migration.down).toBe('function');
    }
  });
});
