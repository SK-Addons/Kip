import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { WidgetTankComponent, TankWidgetConfig } from './widget-tank.component';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { WidgetStreamsDirective } from '../../core/directives/widget-streams.directive';
import type { ITheme } from '../../core/services/app-service';

class MockWidgetRuntimeDirective {
  public options = signal<TankWidgetConfig>(WidgetTankComponent.DEFAULT_CONFIG);
}

class MockWidgetStreamsDirective {
  public observe(): void {
    // No-op in unit test
  }
}

@Component({
  standalone: true,
  imports: [WidgetTankComponent],
  template: `
    <widget-tank
      [id]="id"
      [type]="type"
      [theme]="theme"
    />
  `
})
class TestHostComponent {
  public id = 'tank-test-1';
  public type = 'WidgetTank';
  public theme: ITheme | null = null;
}

describe('WidgetTankComponent (Host2)', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TestHostComponent],
      providers: [
        { provide: WidgetRuntimeDirective, useClass: MockWidgetRuntimeDirective },
        { provide: WidgetStreamsDirective, useClass: MockWidgetStreamsDirective }
      ]
    }).compileComponents();
  });

  it('should create and render default tank values', () => {
    const fixture = TestBed.createComponent(TestHostComponent);
    fixture.detectChanges();

    const tankEl: HTMLElement = fixture.nativeElement.querySelector('widget-tank');
    expect(tankEl).toBeTruthy();

    const tankCmp = fixture.debugElement.children[0].componentInstance as WidgetTankComponent;
    expect(tankCmp.levelPercentage()).toBe(0);
    expect(tankCmp.formattedVolume()).toBe('0 L');
    expect(tankCmp.activeColor()).toBe('#0288d1');
  });

  it('should compute percentage and volume from capacity when currentVolume is absent', () => {
    const fixture = TestBed.createComponent(TestHostComponent);
    fixture.detectChanges();

    const tankCmp = fixture.debugElement.children[0].componentInstance as WidgetTankComponent;
    tankCmp.currentLevelRatio.set(0.5);
    fixture.detectChanges();

    expect(tankCmp.levelPercentage()).toBe(50);
    expect(tankCmp.formattedVolume()).toBe('100 L');
  });
});

