import { Component, OnInit, input, output, inject } from '@angular/core';
import { ThemeService } from '../../core/theme/theme.service';
import { UntypedFormGroup, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { MatIconButton } from '@angular/material/button';
import { MatOption } from '@angular/material/core';
import { MatSelect, MatSelectTrigger } from '@angular/material/select';
import { ColorLabelComponent } from '../../widget-kit/options/color-label/color-label.component';
import { MatInput } from '@angular/material/input';
import { MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatCard, MatCardContent } from '@angular/material/card';

export interface IDeleteEventObj {
  ctrlIndex: number,
  pathID: string
}

@Component({
    selector: 'boolean-control-config',
    templateUrl: './boolean-control-config.component.html',
  styleUrls: ['./boolean-control-config.component.scss'],
    imports: [FormsModule, ReactiveFormsModule, MatCard, MatCardContent, MatFormField, MatLabel, MatError, MatInput, MatSelect, MatSelectTrigger, MatOption, ColorLabelComponent, MatIconButton, MatCheckboxModule, MatIconModule]
})
export class BooleanControlConfigComponent implements OnInit {
  private themeService = inject(ThemeService);
  readonly ctrlFormGroup = input.required<UntypedFormGroup>();
  readonly controlIndex = input.required<number>();
  readonly arrayLength = input.required<number>();
  public readonly deleteCtrl = output<IDeleteEventObj>();
  public readonly moveUp = output<number>();
  public readonly moveDown = output<number>();
  protected colors: readonly { label: string; value: string }[] = [];

  ngOnInit(): void {
    this.colors = this.themeService.configurableThemeColors;
  }

  public deleteControl() {
    const pathID = this.ctrlFormGroup().get('pathID')?.value;
    const delEvent: IDeleteEventObj = {
      ctrlIndex: this.controlIndex(),
      pathID: typeof pathID === 'string' ? pathID : ''
    };
    this.deleteCtrl.emit(delEvent);
  }

  public moveCtrlUp() {
    this.moveUp.emit(this.controlIndex());
  }

  public moveCtrlDown() {
    this.moveDown.emit(this.controlIndex());
  }
}
