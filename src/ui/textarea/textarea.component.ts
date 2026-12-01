import {Component, computed, input, signal} from '@angular/core';
import {NgClass} from '@angular/common';
import {ValidationFeedbackComponent} from '../validation-feedback/validation-feedback.component';
import {UiFormControl} from '../core/abstract/ui-form-control.abstract';

@Component({
    selector: 'ui-textarea',
    imports: [
        NgClass,
        ValidationFeedbackComponent
    ],
    templateUrl: './textarea.component.html',
    host: {class: 'block w-full'}
})
export class TextareaComponent extends UiFormControl {
    id = computed(() => self.crypto.randomUUID());
    hideValidation = signal(false);

    placeholder = input<string>('');
    rows = input<number>(4);
    /** Monospace font, e.g. for HTML / CSS source. */
    code = input<boolean>(false);
    bordered = input<boolean>(true);
}
