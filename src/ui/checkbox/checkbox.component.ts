import {Component, computed, input, output, signal} from '@angular/core';
import {NgClass} from '@angular/common';
import {ValidationFeedbackComponent} from '../validation-feedback/validation-feedback.component';
import {UiFormControl} from '../core/abstract/ui-form-control.abstract';

export type CheckboxSizes = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
export type CheckboxColors =
    'default'
    | 'primary'
    | 'secondary'
    | 'accent'
    | 'info'
    | 'warning'
    | 'success'
    | 'error';

@Component({
    selector: 'ui-checkbox',
    standalone: true,
    imports: [
        NgClass,
        ValidationFeedbackComponent
    ],
    templateUrl: './checkbox.component.html',
    host: {class: 'block'}
})
export class CheckboxComponent extends UiFormControl<boolean> {
    id = computed(() => self.crypto.randomUUID());
    hideValidation = signal(false);

    label = input<string>('');
    size = input<CheckboxSizes>('md');
    color = input<CheckboxColors>('default');

    change = output<Event>();

    onCheckboxChange(event: Event) {
        const val = (event.target as HTMLInputElement).checked;
        this.value.set(val);
        this.onChange(val);
        this.updateFeedback();
        this.change.emit(event);
    }
}
