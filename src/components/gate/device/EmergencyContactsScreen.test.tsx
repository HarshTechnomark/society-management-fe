import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { navigationMock } from '@/test/helpers';
import { renderGate, testConfig } from '../home/testing';
import { EmergencyContactsScreen } from './EmergencyContactsScreen';

vi.mock('next/navigation', () => navigationMock());

describe('Emergency Contacts (spec 27 11.2)', () => {
  it('national numbers and the society numbers from the cached config, each a tel: button', async () => {
    const config = testConfig();
    config.settings.emergencyContacts = [
      { label: 'Society office', number: '02012345678' },
      { label: 'Chairman', number: '9876543210' },
    ];
    renderGate(<EmergencyContactsScreen />, { cache: { config } });
    for (const n of ['112', '100', '101', '108'])
      expect(screen.getByTestId(`gate-call-${n}`)).toHaveAttribute('href', `tel:${n}`);
    await waitFor(() => expect(screen.getAllByTestId('gate-contact')).toHaveLength(2));
    const [office, chairman] = screen.getAllByTestId('gate-contact');
    expect(office).toHaveAttribute('href', 'tel:02012345678');
    expect(office).toHaveAccessibleName('Call Society office, 02012345678');
    // in full on purpose (not a resident's mobile)
    expect(chairman).toHaveTextContent('9876543210');
  });

  it('offline: the saved numbers still show, with a note', async () => {
    renderGate(<EmergencyContactsScreen />, { online: false });
    expect(await screen.findByTestId('gate-contact')).toHaveAttribute('href', 'tel:02012345678');
    expect(screen.getByTestId('gate-contacts-offline')).toHaveTextContent('saved on this tablet');
  });

  it('empty list and unknown config each say what to do', async () => {
    const config = testConfig();
    config.settings.emergencyContacts = [];
    const { unmount } = renderGate(<EmergencyContactsScreen />, { cache: { config } });
    expect(
      await screen.findByText('No society numbers yet. Ask the office to add them.'),
    ).toBeInTheDocument();
    unmount();
    renderGate(<EmergencyContactsScreen />, { cache: { config: null } });
    expect(screen.getByTestId('gate-contacts-empty')).toHaveTextContent('Connect to the internet once');
    expect(screen.getByTestId('gate-call-112')).toBeInTheDocument();
  });
});
