import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import CandidateIntakeProgress from './CandidateIntakeProgress';

describe('CandidateIntakeProgress', () => {
  it('renders pending requirements as readable, grouped items rather than raw JSON', () => {
    const markup = renderToStaticMarkup(
      <CandidateIntakeProgress
        progress={{
          pending: [
            {
              key: 'field-aadhaarNumber',
              label: 'Provide your Aadhaar number',
              type: 'profile',
            },
            {
              key: 'document-AADHAAR',
              label: 'Upload your Aadhaar document',
              type: 'document',
              documentType: 'AADHAAR',
            },
            {
              key: 'address-detail-current_city',
              label: 'Provide your city',
              type: 'profile',
              category: 'ADDRESS',
            },
          ],
          pendingCount: 3,
          profileComplete: false,
        }}
      />,
    );

    expect(markup).toContain('3 pending');
    expect(markup).toContain('Provide your Aadhaar number');
    expect(markup).toContain('Upload your Aadhaar document');
    expect(markup).toContain('Address');
    expect(markup).not.toContain('field-aadhaarNumber');
  });

  it('shows a completed state when all intake requirements are complete', () => {
    const markup = renderToStaticMarkup(
      <CandidateIntakeProgress progress={{ pending: [], pendingCount: 0, profileComplete: true }} />,
    );

    expect(markup).toContain('Complete');
    expect(markup).toContain('All required candidate details have been submitted.');
  });
});
