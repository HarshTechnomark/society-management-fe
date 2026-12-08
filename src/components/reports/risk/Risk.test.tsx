import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AnomalyNote } from './AnomalyNote';
import { RiskBand } from './RiskBand';

describe('RiskBand (F22, BR-24-45)', () => {
  it('shows the score, the band chip and the advisory hint', () => {
    render(<RiskBand score={82} band="HIGH" />);
    const cell = screen.getByTestId('risk-band');
    expect(cell).toHaveTextContent('82High riskAdvisory only');
    expect(cell).toHaveAttribute('title', expect.stringMatching(/^Advisory only/));
  });

  it('works out the band from the score when the row has none, and clamps', () => {
    const { rerender } = render(<RiskBand score={55} />);
    expect(screen.getByText('Medium')).toBeInTheDocument();
    rerender(<RiskBand score={12} band={null} />);
    expect(screen.getByText('Low')).toBeInTheDocument();
    rerender(<RiskBand score={130} />);
    expect(screen.getByTestId('risk-band')).toHaveTextContent('100High');
    rerender(<RiskBand score={Number.NaN} />);
    expect(screen.getByTestId('risk-band')).toHaveTextContent('-Advisory only');
  });
});

describe('AnomalyNote (F21, BR-24-42)', () => {
  it('renders nothing without a flag', () => {
    const { container, rerender } = render(<AnomalyNote anomaly={null} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<AnomalyNote anomaly={{ flagged: false, zScore: '1.20', text: '' }} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the server text and the z-score', () => {
    render(
      <AnomalyNote
        anomaly={{
          flagged: true,
          zScore: '2.41',
          text: 'Dues outstanding is ₹4.2 L above its 6-month average',
        }}
      />,
    );
    const note = screen.getByRole('note');
    expect(note).toHaveTextContent('Unusual: Dues outstanding is ₹4.2 L above its 6-month average');
    expect(note).toHaveTextContent('(z-score 2.41)');
  });
});
