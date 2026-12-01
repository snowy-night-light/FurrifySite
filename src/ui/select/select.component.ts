import {Component, computed, input, output, signal} from '@angular/core';
import {NgClass} from '@angular/common';
import {ValidationFeedbackComponent} from '../validation-feedback/validation-feedback.component';
import {UiFormControl} from '../core/abstract/ui-form-control.abstract';

export type SelectSizes = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
export type SelectColors =
    'default'
    | 'neutral'
    | 'primary'
    | 'secondary'
    | 'accent'
    | 'info'
    | 'warning'
    | 'danger'
    | 'success'
    | 'error'
    | 'ghost'
    | 'white';

export interface SelectOption {
    label: string;
    value: any;
    disabled?: boolean;
}

@Component({
    selector: 'ui-select',
    standalone: true,
    imports: [
        NgClass,
        ValidationFeedbackComponent
    ],
    templateUrl: './select.component.html',
    styleUrl: './select.component.css',
    host: {class: 'block w-full'}
})
export class SelectComponent extends UiFormControl<any> {
    id = computed(() => self.crypto.randomUUID());
    hideValidation = signal(false);

    options = input<SelectOption[]>([]);
    placeholder = input<string>('Select an option...');

    rounded = input<boolean>(false);
    bordered = input<boolean>(true);
    size = input<SelectSizes>('md');
    color = input<SelectColors>('default');

    focus = output<FocusEvent>();
    change = output<Event>();

    onSelectChange(event: Event) {
        const val = (event.target as HTMLSelectElement).value;
        this.value.set(val);
        this.onChange(val);
        this.updateFeedback();
        this.change.emit(event);
    }
}
