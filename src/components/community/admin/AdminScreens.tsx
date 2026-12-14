'use client';
/**
 * Admin › Community screens of spec 11.8-11.13 (part d), one file per section; the route pages import them from here.
 * Each screen is wrapped in `AdminSectionGate`, so a member without the section's permission or plan makes no calls.
 */
import { AdminSectionGate } from './AdminCommunityFrame';
import {
  GroupsAdminScreen as Groups,
  LostFoundAdminScreen as LostFound,
  MarketplaceAdminScreen as Marketplace,
} from './ContentAdminScreens';
import { EventsAdminScreen as Events } from './EventsAdminScreen';
import { ModerationScreen as Moderation } from './ModerationScreen';
import { PostsAdminScreen as Posts } from './PostsAdminScreen';
import { RestrictionsScreen as Restrictions } from './RestrictionsScreen';
import { SettingsScreen as Settings } from './SettingsScreen';

export const ModerationScreen = () => (
  <AdminSectionGate section="moderation">
    <Moderation />
  </AdminSectionGate>
);
export const PostsAdminScreen = () => (
  <AdminSectionGate section="posts">
    <Posts />
  </AdminSectionGate>
);
export const EventsAdminScreen = () => (
  <AdminSectionGate section="events">
    <Events />
  </AdminSectionGate>
);
export const MarketplaceAdminScreen = () => (
  <AdminSectionGate section="marketplace">
    <Marketplace />
  </AdminSectionGate>
);
export const GroupsAdminScreen = () => (
  <AdminSectionGate section="groups">
    <Groups />
  </AdminSectionGate>
);
export const LostFoundAdminScreen = () => (
  <AdminSectionGate section="lostFound">
    <LostFound />
  </AdminSectionGate>
);
export const RestrictionsScreen = () => (
  <AdminSectionGate section="restrictions">
    <Restrictions />
  </AdminSectionGate>
);
export const SettingsScreen = () => (
  <AdminSectionGate section="settings">
    <Settings />
  </AdminSectionGate>
);
