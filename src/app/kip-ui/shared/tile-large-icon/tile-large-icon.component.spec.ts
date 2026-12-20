import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import {  TileLargeIconComponent } from './tile-large-icon.component';
import { ensureTestIconsReady } from '../../../../test-helpers/icon-test-utils';

describe(' TileLargeIconComponent', () => {
  let component:  TileLargeIconComponent;
  let fixture: ComponentFixture< TileLargeIconComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ TileLargeIconComponent]
    })
    .compileComponents();

    ensureTestIconsReady();
    fixture = TestBed.createComponent( TileLargeIconComponent);
    component = fixture.componentInstance;
    // Provide required inputs before first detectChanges
    fixture.componentRef.setInput('svgIcon', 'dashboard-dashboard');
    fixture.componentRef.setInput('iconSize', 48);
    fixture.componentRef.setInput('label', 'Dashboard');
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('marks the current tile of its list for screen readers', () => {
    const tile: HTMLElement = fixture.nativeElement.querySelector('[role=button]');
    expect(tile.hasAttribute('aria-current')).toBe(false);

    fixture.componentRef.setInput('active', true);
    fixture.detectChanges();

    expect(tile.getAttribute('aria-current')).toBe('true');
    expect(tile.hasAttribute('aria-pressed')).toBe(false);
  });
});
