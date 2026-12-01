import { describe, expect, it } from 'vitest';

import { formularyFor } from './demo-formulary';

describe('formularyFor', () => {
  it('differs between the two demo insurers', () => {
    expect(formularyFor('ins-mdc')).not.toEqual(formularyFor('ins-adk'));
  });

  it('ins-mdc: covers amoxicilline, prior authorisation for paracétamol, lists nothing else', () => {
    const f = formularyFor('ins-mdc');
    expect(f.find((e) => e.catalogueItemId === 'cat-amox-500')).toMatchObject({ covered: true });
    expect(f.find((e) => e.catalogueItemId === 'cat-para-500')).toMatchObject({
      covered: true,
      requiresPriorAuthorisation: true,
    });
    expect(f).toHaveLength(2);
  });

  it('an unknown insurer has an empty formulary', () => {
    expect(formularyFor('ins-unknown')).toEqual([]);
  });
});
