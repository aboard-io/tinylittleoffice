/**
 * <to-home>: the site's home page (kit/ui/home.ts): the apps as rows, each with its templates and the documents saved
 * on this device, and the foot. Choosing one changes this frame's hash, which does nothing here (Site/Shell's Home
 * opens it). A host lists its own documents, and gets an app's templates from `appOf(id).templates()`.
 */
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../src/kit/ui/home.ts';

const meta = { title: 'Site/Home', component: 'to-home', parameters: { page: true }, render: () => html`<to-home></to-home>` } satisfies Meta;
export default meta;

/** The home page without saved documents. */
export const Home: StoryObj = {};
