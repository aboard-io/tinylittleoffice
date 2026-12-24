/** <to-insert>: the Insert menu of every bar, a <to-menu> with that name and a plus icon. The app sets its items. */
import { ToMenu } from './menu.ts';
import { UI } from '../draw/icons.ts';
import { t } from '../core/i18n.ts';

export class ToInsert extends ToMenu {
  constructor() {
    super();
    this.icon = UI.plus;
    this.caret = true;
    // Typing narrows the list: "ta" finds Table, "qr" the QR code.
    this.filter = true;
  }
  protected labelText(): string {
    return this.label || t('common-insert');
  }
}
customElements.define('to-insert', ToInsert);
