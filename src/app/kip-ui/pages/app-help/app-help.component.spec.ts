import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppHelpComponent } from './app-help.component';
import { provideHttpClient, withInterceptorsFromDi, withXhr } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { ApplicationRef, Component, NO_ERRORS_SCHEMA } from '@angular/core';
import { MarkdownComponent } from 'ngx-markdown';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { MatDividerModule } from '@angular/material/divider';
import { BehaviorSubject } from 'rxjs';

type NavArgs = [
    unknown
]; // minimal tuple placeholder for single-arg navigate signature used
class MockRouter {
    navigateCalls: NavArgs[] = [];
    navigate(commands: unknown[]): void { this.navigateCalls.push([commands]); }
}
class MockActivatedRoute {
    private readonly _paramMap = new BehaviorSubject(convertToParamMap({}));
    readonly paramMap = this._paramMap.asObservable();

    setPage(page: string | null): void {
        this._paramMap.next(page ? convertToParamMap({ page }) : convertToParamMap({}));
    }
}

// Minimal stub replacing <markdown [src]="..."> usage so we avoid real MarkdownService dependency
@Component({
    selector: 'markdown',
    standalone: true,
    template: '<ng-content></ng-content>'
})
class MarkdownStubComponent {
}

describe('AppHelpComponent', () => {
    let component: AppHelpComponent;
    let fixture: import('@angular/core/testing').ComponentFixture<AppHelpComponent>;
    let router: MockRouter;
    let activatedRoute: MockActivatedRoute;
    let httpMock: HttpTestingController;
    let appRef: ApplicationRef;

    const mockMenu = [
        {
            title: 'Group A',
            items: [
                { title: 'Intro', file: 'intro.md' },
                { title: 'Ignored', file: 'image.png' } // non-md filtered out
            ]
        },
        { title: 'Usage', file: 'usage.md' }
    ];

    beforeEach(async () => {
        vi.clearAllMocks();
        router = new MockRouter();
        activatedRoute = new MockActivatedRoute();
        await TestBed.configureTestingModule({
            imports: [AppHelpComponent],
            providers: [
                { provide: Router, useValue: router },
                { provide: ActivatedRoute, useValue: activatedRoute },
                provideHttpClient(withXhr(), withInterceptorsFromDi()),
                provideHttpClientTesting()
            ]
        })
            .overrideComponent(AppHelpComponent, {
            set: {
                // Re-declare only needed imports without real MarkdownComponent
                imports: [MatButtonModule, MatMenuModule, MatDividerModule, MarkdownStubComponent],
                // Simplified template (no <markdown> usage) to focus on logic
                template: `
            <button mat-flat-button [matMenuTriggerFor]="helpMenu" [disabled]="isLoading() || hasError() || helpFiles().length === 0">
              @if (isLoading()) { Loading... } @else { Table of Content }
            </button>
            <mat-menu #helpMenu="matMenu">
              <ng-template matMenuContent>
                @if (hasError()) {
                  <button mat-menu-item disabled>Error loading menu</button>
                } @else if (!isLoading() && helpFiles().length === 0) {
                  <button mat-menu-item disabled>No help entries</button>
                } @else {
                  @for (file of helpFiles(); track file.file) {
                    <button mat-menu-item (click)="selectFile(file.file)" [disabled]="selectedFile() === file.file">
                      {{ file.title }}
                    </button>
                  }
                }
              </ng-template>
            </mat-menu>
          <mat-divider></mat-divider>
          @if (hasError()) {
            <div class="markdown-content">Unable to load help content.</div>
          } @else if (isLoading() && helpFiles().length === 0) {
            <div class="markdown-content">Loading help...</div>
          } @else if (selectedFile()) {
            <div class="markdown-content">Selected: {{ selectedFile() }}</div>
          }`
            }
        })
            .compileComponents();

        httpMock = TestBed.inject(HttpTestingController);
        appRef = TestBed.inject(ApplicationRef);
        fixture = TestBed.createComponent(AppHelpComponent); // httpResource constructed eagerly
        component = fixture.componentInstance;
    });

    afterEach(() => {
        httpMock.verify();
    });

    function expectFiles(expected: string[]) {
        const files = component['helpFiles']();
        expect(files.map(f => f.file)).toEqual(expected);
    }

    async function flushMenu(res: object = mockMenu as object) {
        const req = httpMock.expectOne('assets/help-docs/menu.json');
        expect(req.request.method).toBe('GET');
        req.flush(res);
        await appRef.whenStable(); // propagate to resource signals
        fixture.detectChanges();
    }

    it('should create', async () => {
        fixture.detectChanges();
        await flushMenu();
        expect(component).toBeTruthy();
    });

    it('should fetch and filter .md help files', async () => {
        fixture.detectChanges();
        await flushMenu();
        expectFiles(['intro.md', 'usage.md']);
    });

    it('should auto-select first file after load', async () => {
        fixture.detectChanges();
        await flushMenu();
        expect(component['selectedFile']()).toBe('intro.md');
    });

    it('should allow selecting another file', async () => {
        fixture.detectChanges();
        await flushMenu();
        component['selectFile']('usage.md');
        expect(component['selectedFile']()).toBe('usage.md');
        expect(router.navigateCalls[0][0]).toEqual(['/help', 'usage']);
    });

    it('should use route page parameter to select help file', async () => {
        activatedRoute.setPage('usage');
        fixture.detectChanges();
        await flushMenu();
        expect(component['selectedFile']()).toBe('usage.md');
    });

    it('should expose error state on failure', async () => {
        fixture.detectChanges();
        const req = httpMock.expectOne('assets/help-docs/menu.json');
        req.flush('fail', { status: 500, statusText: 'Server Error' });
        await appRef.whenStable();
        fixture.detectChanges();
        expect(component['hasError']()).toBe(true);
        expect(component['helpFiles']().length).toBe(0);
    });

});

describe('AppHelpComponent table of content', () => {
    const menuItem = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('.mat-mdc-menu-item')]
        .find(item => item.textContent?.trim() === name);

    it('opens the pages of a group in a submenu', async () => {
        TestBed.configureTestingModule({
            imports: [AppHelpComponent],
            providers: [
                { provide: ActivatedRoute, useValue: new MockActivatedRoute() },
                provideHttpClient(withXhr(), withInterceptorsFromDi()),
                provideHttpClientTesting()
            ]
        }).overrideComponent(AppHelpComponent, {
            remove: { imports: [MarkdownComponent] },
            add: { imports: [MarkdownStubComponent], schemas: [NO_ERRORS_SCHEMA] }
        });
        const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
        const fixture = TestBed.createComponent(AppHelpComponent);
        fixture.detectChanges();
        TestBed.inject(HttpTestingController).expectOne('assets/help-docs/menu.json').flush([
            { title: 'Welcome', file: 'welcome.md' },
            { title: 'Group A', items: [{ title: 'Intro', file: 'intro.md' }] }
        ]);
        await fixture.whenStable();

        (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.mat-mdc-menu-trigger')!.click();
        await fixture.whenStable();
        expect(menuItem('Group A')?.disabled).toBe(false);
        expect(menuItem('Intro')).toBeUndefined();

        menuItem('Group A')!.click();
        await fixture.whenStable();
        menuItem('Intro')!.click();
        expect(navigate).toHaveBeenCalledWith(['/help', 'intro']);
    });
});
