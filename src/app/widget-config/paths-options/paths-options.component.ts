import { Component, OnInit, input, inject } from '@angular/core';
import { FormGroupDirective, UntypedFormControl, UntypedFormGroup, ReactiveFormsModule } from '@angular/forms';
import { PathControlConfigComponent } from '../path-control-config/path-control-config.component';
import { MatCheckbox } from '@angular/material/checkbox';

@Component({
    selector: 'paths-options',
    templateUrl: './paths-options.component.html',
    styleUrls: ['./paths-options.component.scss'],
    imports: [MatCheckbox, ReactiveFormsModule, PathControlConfigComponent]
})
export class PathsOptionsComponent implements OnInit {
  private rootFormGroup = inject(FormGroupDirective);

  readonly formGroupName = input.required<string>();
  readonly filterSelfPaths = input.required<UntypedFormControl>();

  protected pathControlsGroup?: UntypedFormGroup;

  ngOnInit(): void {
    this.pathControlsGroup = this.rootFormGroup.control.get(this.formGroupName()) as UntypedFormGroup;
  }

  protected get groupPathKeys(): string[] {
    return this.pathControlsGroup ? Object.keys(this.pathControlsGroup.controls) : [];
  }

  protected getPathFormGroup(key: string): UntypedFormGroup {
    return this.pathControlsGroup?.get(key) as UntypedFormGroup;
  }
}
