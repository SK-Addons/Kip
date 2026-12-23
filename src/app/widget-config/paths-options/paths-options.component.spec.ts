import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { FormGroupDirective, UntypedFormControl, UntypedFormGroup } from '@angular/forms';
import { PathsOptionsComponent } from './paths-options.component';

describe('PathsOptionsComponent', () => {
  let component: PathsOptionsComponent;
  let fixture: ComponentFixture<PathsOptionsComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PathsOptionsComponent],
      providers: [
        {
          provide: FormGroupDirective,
          useFactory: () => {
            // Build a minimal root form with required controls the component expects
            const root = new UntypedFormGroup({
              // Top-level group name we will reference via formGroupName input
              paths: new UntypedFormGroup({})
            });
            return { control: root } as Partial<FormGroupDirective> as FormGroupDirective;
          }
        }
      ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(PathsOptionsComponent);
    component = fixture.componentInstance;
    // Provide required inputs
    const set = fixture.componentRef.setInput.bind(fixture.componentRef) as (k: string, v: unknown) => void;
    set('formGroupName', 'paths');
    set('filterSelfPaths', new UntypedFormControl(false));
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
