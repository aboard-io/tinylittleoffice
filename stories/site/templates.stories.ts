/**
 * <to-templates>: the small arrow beside an app's name on the home page, and the dialog of templates that it opens
 * (kit/ui/home.ts), with Blank first and a small preview of each. Choosing one changes this frame's hash, which does
 * nothing here. The dialog navigates the site, so a host reads an app's templates from its definition instead
 * (`templates()`).
 */
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import type { ToTemplates } from '../../src/kit/ui/home.ts';
import '../../src/kit/ui/home.ts';
import { defOf, shown, siteMeta, type SiteArgs } from './site.ts';

/** The element for an app. */
const templatesFor = (app: string) => Object.assign(document.createElement('to-templates') as ToTemplates, { app: defOf(app) });

const meta = { title: 'Site/Templates', component: 'to-templates', ...siteMeta() } satisfies Meta<SiteArgs>;
export default meta;
type Story = StoryObj<SiteArgs>;

/** The closed button: a small arrow, labeled with the app's templates. */
export const Button: Story = { render: (args) => html`${templatesFor(args.app)}` };
/** The open dialog. */
export const Open: Story = { render: (args) => html`${shown(templatesFor(args.app), (el) => el.show())}` };
/** The Diagram Maker's templates, which include a blank for each kind, so the list adds no Blank of its own. */
export const WithItsBlanks: Story = { args: { app: 'diagram' }, render: (args) => html`${shown(templatesFor(args.app), (el) => el.show())}` };
