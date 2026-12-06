import {
	Component, SimpleChanges, ChangeDetectionStrategy,
	Directive, ElementRef, OnInit, Renderer2, input, linkedSignal, forwardRef, inject, DOCUMENT
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgTemplateOutlet } from '@angular/common';

import { merge, Observable, of, Subject } from 'rxjs';
import { debounceTime, distinctUntilChanged, switchMap } from 'rxjs/operators';
import { ServoyBaseComponent, FormattingService, ServoyPublicService, ServoyPublicModule, IJSMenu, IValuelist } from '@servoy/public';
import { NgbTypeahead } from '@ng-bootstrap/ng-bootstrap';

@Component({
	selector: 'bootstrapextracomponents-navbar',
	templateUrl: './navbar.html',
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { '(keydown)': 'onKeyDown($event)' },
	standalone: true,
	imports: [FormsModule, NgTemplateOutlet, ServoyPublicModule, NgbTypeahead, forwardRef(() => SvyAttributes)]
})
export class ServoyBootstrapExtraNavbar extends ServoyBaseComponent<HTMLDivElement> {

	readonly brandText = input<string | undefined>(undefined);
	readonly styleClass = input<string | undefined>(undefined);
	readonly brandTextTabindex = input<string | undefined>(undefined);
	readonly brandLogo = input<string | undefined>(undefined);
	readonly brandLogoStyleClass = input<string | undefined>(undefined);
	readonly brandLogoTabindex = input<string | undefined>(undefined);
	readonly visible = input<boolean | undefined>(undefined);
	readonly inverse = input<boolean | undefined>(undefined);
	readonly fixed = input<string | undefined>(undefined);
	readonly markClickedItemActive = input<boolean | undefined>(undefined);
	readonly iconCollapseStyleClass = input<string | undefined>(undefined);
	readonly collapsing = input<boolean | undefined>(undefined);
	readonly collapseOnClick = input<boolean | undefined>(undefined);

	readonly menuItems = input<MenuItem[] | undefined>(undefined);
	readonly servoyMenu = input<IJSMenu | undefined>(undefined);

	readonly onMenuItemClicked = input<((e: Event, menuItem: BaseMenuItem) => void) | undefined>(undefined);
	readonly onBrandClicked = input<((e: Event) => void) | undefined>(undefined);

	_menuItems = linkedSignal<MenuItem[]>(() => this.menuItems() ?? []);

	focusSubjects = new Array<Subject<string>>();
	typeaheadInit = false;
	indexToFocus = 0;
	firstShow = true;

	public readonly formattingService = inject(FormattingService);
	private readonly document = inject(DOCUMENT);
	private readonly servoyService = inject(ServoyPublicService);

	onKeyDown(event: KeyboardEvent) {
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			this.navigateSubMenu(event.target as Element, event.key);
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			this.navigateSubMenu(event.target as Element, event.key);
		} else if (event.key === 'Escape') {
			this.closeSubMenu(event.target as Element)
		} else if (event.key === 'Enter') {
			this.closeOtherSubMenu(event.target as Element);
		}
	}

	svyOnInit() {
		super.svyOnInit();
		this.copyServoyMenu();
	}

	svyOnChanges(changes: SimpleChanges) {
		super.svyOnChanges(changes);
		if (changes.menuItems && !this.servoyMenu()) {
			this.initTypeaheads(changes.menuItems.currentValue);
		}
		if (changes.servoyMenu) {
			this.copyServoyMenu();
			this.initTypeaheads(this._menuItems());
		}
	}

	isTrustedHTML(): boolean {
		if (this.servoyApi().trustAsHtml()) {
			return true;
		}
		return false;
	}

	applyBlurOnEnter(e: KeyboardEvent) {
		if (this.formattingService.testKeyPressed(e, 13)) {
			this.doBlur(e);
		}
	}

	applyClickOnEnter(e: KeyboardEvent, menuItem: MenuItem, index: number) {
		if (this.formattingService.testKeyPressed(e, 13)) {
			this.onInputChange(menuItem, index);
			this.navBarClicked(e);
		}
	}

	doBlur(e: Event) {
		(e.target as HTMLElement).blur();
	}

	onInputChange(menuItem: MenuItem, index: number) {
		const servoyMenu = this.servoyMenu();
		if (servoyMenu) {
			servoyMenu.pushDataProviderValue('Navbar', 'dataProviderValue', index, menuItem.dataProvider);
		} else {
			this.servoyApi().apply('menuItems[' + index + '].dataProvider', menuItem.dataProvider);
		}
	}

	resultFormatter = (result: { displayValue: string; realValue: any }) => {
		if (result.displayValue === null) return '';
		if (result.displayValue === '') return '\u00A0';
		//return this.formattingService.format(result.displayValue, null, false);
		return result.displayValue;
	};

	inputFormatterWrap(menuItem: MenuItem): (item: any) => string {
		return (result: any) => {
			if (result === null) return '';
			if (result.displayValue !== undefined) result = result.displayValue;
			else if (menuItem.valuelist?.hasRealValues()) {
				// on purpose test with == so that "2" equals to 2
				const value = menuItem.valuelist.find((item) => {
					 
					if (item.realValue == result) {
						return true;
					}
					if (item.realValue instanceof Date && result instanceof Date) {
						return item.realValue.getTime() === result.getTime();
					}
					return false;
				});
				if (value) {
					result = value.displayValue;
				}
			}
			// return this.formattingService.format(result, null, false);
			return result;
		}
	}

	doSvyApply(event: Event, index: number) {
		const menuItem = this._menuItems()[index];
		if (!menuItem) {
			return;
		}
		if (menuItem.valuelist && menuItem.valuelist.length > 0 && menuItem.valuelist[0].displayValue) {
			let hasMatchingDisplayValue = false;
			for (const vlValue of menuItem.valuelist) {
				if ((event.target as HTMLInputElement).value === vlValue.displayValue) {
					menuItem.dataProvider = vlValue.realValue;
					hasMatchingDisplayValue = true;
					break;
				}
			}
			if (!hasMatchingDisplayValue) {
				menuItem.dataProvider = null;
				(event.target as HTMLInputElement).value = '';
			}
		} else if (menuItem.valuelist && !menuItem.valuelist.hasRealValues()) {
			menuItem.dataProvider = (event.target as HTMLInputElement).value;
		}
		this.onInputChange(menuItem, index);
		this.navBarClicked(event);
	}

	valueChanged(value: { displayValue: string; realValue: any }, index: number) {
		const menuItem = this._menuItems()[index];
		if (!menuItem) {
			return;
		}
		if (value && value.realValue !== undefined) menuItem.dataProvider = value.realValue;
		else if (value) menuItem.dataProvider = value;
		else menuItem.dataProvider = null;
		this.onInputChange(menuItem, index);
	}

	navBarClicked(event: Event) {
		event.preventDefault();
		let $target = event.target as Element;
		if ($target.getAttribute('id') === 'navbar-collapse') {
			//click on navbar (background)
			return;
		}
		const li = $target.closest('li');
		if (li && li.classList.contains('disabled')) {
			//disabled entry
			return;
		}
		if (event.type === 'click' && $target.tagName === 'INPUT') {
			//skip simple click in Input
			return;
		}
		if (event.type === 'click' && $target.closest('.dropdown-menu .dropdown-item')) {
			//submenu items are already handled on mousedown, the click that follows bubbles up to the navbar ul;
			//handling it again would call onMenuItemClicked/onAction twice when the menu stays open (#50)
			return;
		}

		/** adjust fixed position of navbar dropdown when right aligned */

		// if the user clicked on the icon contained in the navbar-dropdown 'anchor' set target to the parent (which contains svy-navar-dropdown)
		if ($target.parentElement!.classList.contains('svy-navbar-dropdown')) {
			$target = $target.parentElement!;
		}

		this.positionMenu($target);

		const itemClicked = this.getItem(event);
		this.makeItemActive(itemClicked!);
		const onMenuItemClicked = this.onMenuItemClicked();
		if (itemClicked && itemClicked.onAction) {
			const jsEvent = this.servoyService.createJSEvent(event as any, 'action');
			itemClicked.onAction(jsEvent, this.createItemArg(itemClicked));
		} else if (itemClicked && onMenuItemClicked) {
			onMenuItemClicked(event, this.createItemArg(itemClicked));
		}
	}

	positionMenu($target: Element) {
		// if clicked on a dropdown menu
		if ($target.classList.contains('svy-navbar-dropdown')) { // if is a dropdown menu
			this.indexToFocus = 0;
			this.firstShow = true;

		const parent = $target.parentElement!;
		const nav = $target.closest('.navbar-nav');
		const div = parent.querySelector('div');

			// only if is right aligned
			if (nav && div && (nav.classList.contains('ms-auto') || nav.classList.contains('me-auto'))) {

				const ITEM_POSITION = {
					LEFT: 'left',
					RIGHT: 'right'
				};

				let alignPosition = '';
				if (nav.classList.contains('ms-auto')) {
					alignPosition = ITEM_POSITION.RIGHT;
				} else if (nav.classList.contains('me-auto')) {
					alignPosition = ITEM_POSITION.LEFT;
				}

				const dialog = $target.closest('.svy-dialog');

				// make sure the menu is not collapsed because min-width < 768
				const viewPortWidth = this.document.defaultView!.innerWidth;
				//if (viewPortWidth >= 768) {
				if (!this.isCollapseIn()) {
					const position = dialog ? dialog.getBoundingClientRect() : null;
					const boundingRect = $target.getBoundingClientRect();
					let alignLocation: number;
				if (alignPosition === ITEM_POSITION.RIGHT) {  // anchor the sub-menu to the right
					let right: number;
					if (dialog) {
						right = position!.left + position!.width - (boundingRect.left + boundingRect.width);
					} else {
						right = viewPortWidth - (boundingRect.left + boundingRect.width);
					}
					alignLocation = right;
				} else { // anchor the sub-menu to the left
					let left: number;
					if (dialog) {
						left = boundingRect.left - position!.left;
					} else {
							left = boundingRect.left;
						}
						alignLocation = left;
					}

					// TODO shall i manage if item if navbar is anchored to the bottom !?
					let top: number;
					if (dialog) {
						top = boundingRect.top + boundingRect.height - position!.top;
					} else {
						top = boundingRect.top + boundingRect.height;
					}

					this.renderer.setStyle(div, 'position', 'fixed');
					this.renderer.setStyle(div, alignPosition, alignLocation + 'px');
					this.renderer.setStyle(div, 'top', top + 'px');
				} else {        // restore default style for the list dropdown
					this.renderer.setStyle(div, 'position', 'static');
					this.renderer.setStyle(div, 'right', 'auto');
					this.renderer.setStyle(div, 'top', '100%');
				}
			}
		}
	}

	isCollapseIn(): boolean {
		const el = this.getNativeElement().querySelector('.navbar-collapse.collapse.in');
		if (el) {
			return true;
		} else {
			return false;
		}
	}

	createItemArg(item: BaseMenuItem): BaseMenuItem {
		let itemText = item.text;
		if ('displayType' in item) {
			if ((item as MenuItem).displayValue) {
				itemText = (item as MenuItem).displayValue;
			}
			if ((item as MenuItem).displayType === 'INPUT' || (item as MenuItem).displayType === 'INPUT_GROUP') {
				itemText = (item as MenuItem).dataProvider != null ? (item as MenuItem).dataProvider + '' : '';
			}
		}
		return { itemId: item.itemId ? item.itemId : null, text: itemText ? itemText : null, userData: item.userData ? item.userData : null } as MenuItem;
	}

	getItem(event: Event) {
		const $target = event.target as Element;
		//collapse menu if in mobile view
		//if ($(window).width() < 768) {
		if (this.isCollapseIn()) {
			//if collapseOnClick is set don't collapse menu if we are selecting a drop-down
			if (this.collapseOnClick()) {
				if (!$target.classList.contains('dropdown')) {

					// check if is a SPAN direct child of dropdown
					if ($target && $target.nodeName === 'SPAN') {
						const parentNode = $target.parentElement;
						if (!parentNode || !parentNode.classList.contains('dropdown')) {
						this.document.getElementById('#' + this.servoyApi().getMarkupId() + '-toggle-button')!.click();
					}
				} else {
					this.document.getElementById('#' + this.servoyApi().getMarkupId() + '-toggle-button')!.click();
					}
				}
			}
		}
		try {
			const dataMenuItemElement = $target.closest('[data-menu-item-id]');
			if (!dataMenuItemElement) {
				return null;
			}
			const itemId = dataMenuItemElement.getAttribute('data-menu-item-id');
			let itemClicked: BaseMenuItem = null as any;
			if (!itemId) {
				return null;
			} else {
                for (const i of Object.keys(this._menuItems())) {
                    const menuItem = (this._menuItems() as any)[i];
                    if (menuItem.itemId === itemId) {
                        itemClicked = menuItem;
                        break;
                    }
                    if (menuItem.subMenuItems) {
                        //dropdown
                        for (const s of Object.keys(menuItem.subMenuItems)) {
                            if (menuItem.subMenuItems[s].itemId === itemId) {
                                itemClicked = menuItem.subMenuItems[s];
                                break;
                            }
                        }
                        if (itemClicked) {
                            break;
                        }
                    }
                }
                if (itemClicked && ('displayType' in itemClicked)) {
                    if ((itemClicked as MenuItem).displayType === 'INPUT' || (itemClicked as MenuItem).displayType === 'INPUT_GROUP') {
                        (itemClicked as MenuItem).displayValue = (event.target as HTMLInputElement).value;
                    }
                }
                return itemClicked;
			}
		} catch (e) {
			console.log('Error when trying to figure out navbar itemId: ' + (e as any).message);
		}
		return null;
	}

	makeItemActive(item: BaseMenuItem) {
		if (!item || !this.markClickedItemActive()) {
			return;
		}
		for (const i of Object.keys(this._menuItems())) {
			const menuItem = (this._menuItems() as any)[i];
			if (menuItem.itemId === item.itemId) {
				menuItem.isActive = true;
			} else if (menuItem.isActive === true) {
				menuItem.isActive = false;
			}
		}
		this.servoyApi().callServerSideApi('setMenuSelectedInternal', [item.itemId]);
	}

	requestFocus(itemId: string) {
		const inputEl = this.getNativeElement().querySelector('[data-menu-item-id="' + itemId + '"]');
		if (inputEl instanceof HTMLElement) inputEl.focus();
	}

	getLocation(itemId: string) {
		if (itemId) {
			const el = this.getNativeElement().querySelector('[data-menu-item-id="' + itemId + '"]');
			if (el) {
				const position = el.getBoundingClientRect();
				return { x: position.left, y: position.top };
			}

		}
		return null;
	}

	getSize(itemId: string) {
		if (itemId) {
			const el = this.getNativeElement().querySelector('[data-menu-item-id="' + itemId + '"]');
			if (el) {
				const position = el.getBoundingClientRect();
				return { width: position.width, height: position.height };
			}
		}
		return null;
	}

	getFilterValues(index: number) {
		const menuItems = this._menuItems();
		this.initTypeaheads(menuItems);
		const item = menuItems[index];
		const focus$ = this.focusSubjects[index];
		return (text$: Observable<string>) => {
			const debouncedText$ = text$.pipe(debounceTime(200), distinctUntilChanged());
			const inputFocus$ = focus$;

			return merge(debouncedText$, inputFocus$).pipe(switchMap(term => (term === '' ? of(item.valuelist)
				: item.valuelist.filterList(term))));
		};
	}

	initTypeaheads(items: MenuItem[]) {
		if (!this.typeaheadInit && items) {
			this.typeaheadInit = true;
			for (let i = 0; i < items.length; i++) {
				const menuItem = items[i];
				if (menuItem.valuelist && (menuItem.displayType === 'INPUT' || menuItem.displayType === 'INPUT_GROUP')) {
					this.focusSubjects[i] = new Subject<string>();
				} else {
					this.focusSubjects[i] = null as any;
				}
			}
		}
	}

	onFocus(index: number) {
		this.focusSubjects[index].next('');
	}

	clickBrand(event: Event) {
		event.preventDefault();
		const onBrandClicked = this.onBrandClicked();
		if (onBrandClicked) {
			onBrandClicked(event);
		}
	}

	toggleCollapse() {
		const el = this.getNativeElement().querySelector('.navbar-collapse');
		if (el) {
			if (el.classList.contains('show')) {
				this.renderer.removeClass(el, 'show');
			} else {
				this.renderer.addClass(el, 'show');
			}
		}
	}

	openMenu(event: MouseEvent) {
		this.showSubMenu(event.target as Element);
	}

	openSubMenu(itemId: string) {
		this.showSubMenu(this.getNativeElement().querySelector("[data-menu-item-id='" + itemId + "']")!);

	}

	showSubMenu(element: Element) {
		if (element) {
			this.positionMenu(element);
			element = element.closest('.dropdown')!;
			if (element) {
				element = element.querySelector('.dropdown-menu')!;
			}
			if (element) {
				this.renderer.addClass(element, 'show');
				const closeOnClick = () => {
					this.renderer.removeClass(element, 'show');
					this.document.removeEventListener('mousedown', closeOnClick);
				};
				this.document.addEventListener('mousedown', closeOnClick);
			}
		}
	}

	closeSubMenu(element: Element) {
		if (element) {
			element = element.closest('.dropdown')!;
			if (element) {
				element = element.querySelector('.dropdown-menu')!;
				if (element) {
					this.renderer.removeClass(element, 'show');
				}
			}
		}
	}

	closeOtherSubMenu(element: Element) {
		if (element) {
			element = element.closest('.dropdown')!;
			if (element) {
				element = element.querySelector('.dropdown-menu')!;
				if (element) {
					const allSubMenus = element.closest('bootstrapextracomponents-navbar')!.querySelectorAll('.dropdown-menu');
					allSubMenus.forEach((item) => item !== element && this.closeSubMenu(item));
				}
			}
		}
	}

	navigateSubMenu(element: Element, direction: String) {
		if (element) {
			element = element.closest('.dropdown')!;
			if (element) {
				element = element.querySelector('.dropdown-menu')!;
				if (element.classList.contains('show')) {
					const elements = element.querySelectorAll('a');
					if (!this.firstShow) {
						if (direction === 'ArrowDown' && this.indexToFocus < (elements.length - 1)) {
							this.indexToFocus++;
						} else if (direction === 'ArrowUp' && this.indexToFocus > 0) {
							this.indexToFocus--;
						}
					}
					elements[this.indexToFocus].focus();
					this.firstShow = false;
				} else {
					this.indexToFocus = 0;
					this.firstShow = true;
					this.closeOtherSubMenu(element);
					this.showSubMenu(element);
				}
			}
		}
	}

	private copyServoyMenu() {
		const servoyMenu = this.servoyMenu();
		if (servoyMenu) {
			const oldMenu = [];
			if (servoyMenu.items && servoyMenu.items.length > 0) {
				for (const source of servoyMenu.items) {
					const menuItem = {} as MenuItem;
					menuItem.text = source.menuText;
					menuItem.itemId = source.itemID;
					menuItem.styleClass = source.styleClass;
					menuItem.enabled = source.enabled;
					menuItem.iconName = source.iconStyleClass;
					menuItem.tabindex = source.extraProperties?.Navbar?.tabindex;
					menuItem.userData = source.extraProperties?.Navbar?.userData;
					menuItem.attributes = source.extraProperties?.Navbar?.attributes;
					menuItem.position = source.extraProperties?.Navbar?.position;
					menuItem.displayType = source.extraProperties?.Navbar?.displayType;
					menuItem.dataProvider = source.extraProperties?.Navbar?.dataProviderValue;
					menuItem.valuelist = source.extraProperties?.Navbar?.valuelist;
					menuItem.tooltip = source.tooltipText;
					menuItem.inputButtonText = source.extraProperties?.Navbar?.inputButtonText;
					menuItem.inputButtonStyleClass = source.extraProperties?.Navbar?.inputButtonStyleClass;
					menuItem.isActive = source.isSelected;
					if (source.items && source.items.length > 0) {
						menuItem.subMenuItems = [];
						for (const childSource of source.items) {
							const subMenuItem = {} as SubMenuItem;
							subMenuItem.text = childSource.menuText;
							subMenuItem.itemId = childSource.itemID;
							subMenuItem.styleClass = childSource.styleClass;
							subMenuItem.enabled = childSource.enabled;
							subMenuItem.iconName = childSource.iconStyleClass;
							subMenuItem.tabindex = childSource.extraProperties?.Navbar?.tabindex;
							subMenuItem.userData = childSource.extraProperties?.Navbar?.userData;
							subMenuItem.isDivider = childSource.extraProperties?.Navbar?.isDivider;
							menuItem.subMenuItems.push(subMenuItem);
						}
					}
					oldMenu.push(menuItem);
				}
			}
			this._menuItems.set(oldMenu);
		}
	}
}
interface BaseMenuItem {
	text: string;
	itemId: string;
	tabindex: string;
	enabled: boolean;
	styleClass: string;
	userData: any;
	iconName: string;
	onAction: (...args: unknown[]) => void;
}

export interface MenuItem extends BaseMenuItem {
	attributes: { key: string; value: string }[];
	subMenuItems: SubMenuItem[];
	position: string;
	displayType: string;
	dataProvider: any;
	displayValue: string;
	inputButtonText: string;
	inputButtonStyleClass: string;
	isActive: boolean;
	tooltip: string;
	valuelist: IValuelist;
}

interface SubMenuItem extends BaseMenuItem {
	isDivider: boolean;
}

@Directive({
	// eslint-disable-next-line @angular-eslint/directive-selector
	selector: '[svyAttributes]',
	standalone: true
})
 
export class SvyAttributes implements OnInit {
	readonly attributes = input<{
		key: string;
		value: string;
	}[] | undefined>(undefined, { alias: 'svyAttributes' });

	constructor(private el: ElementRef, private renderer: Renderer2) {

	}

	ngOnInit(): void {
		const attributes = this.attributes();
		if (attributes) {
			attributes.forEach(attribute => this.renderer.setAttribute(this.el.nativeElement, attribute.key, attribute.value));
		}
	}
}
