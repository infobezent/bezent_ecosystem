import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { HiringPipelinePage } from '../pages/HiringPipelinePage';
import { INITIAL_CANDIDATES } from './fixtures/mockCandidates';
import { INITIAL_JOB_OPENINGS } from './fixtures/mockJobOpenings';

describe('HiringPipelinePage', () => {
  it('renders the Hiring Pipeline page header, conversion metrics, and candidate list', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <HiringPipelinePage
          initialCandidates={INITIAL_CANDIDATES}
          initialJobs={INITIAL_JOB_OPENINGS}
        />
      </MemoryRouter>,
    );

    expect(html).toContain('Hiring Pipeline');
    expect(html).toContain('Active In Pipeline');
    expect(html).toContain('In Evaluation');
    expect(html).toContain('Offers &amp; Hires');
    expect(html).toContain('Conversion Rate');
    expect(html).toContain('Applied Role');
    expect(html).toContain('Applied Date');
    expect(html).toContain('Stage');
  });

  it('renders loading placeholder when initial data is not provided', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <HiringPipelinePage />
      </MemoryRouter>,
    );

    expect(html).toContain('Loading hiring pipeline');
  });
});
