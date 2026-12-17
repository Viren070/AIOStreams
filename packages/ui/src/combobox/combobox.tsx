import { cva } from 'class-variance-authority';
import equal from 'fast-deep-equal';
import * as React from 'react';
import {
  BasicField,
  BasicFieldOptions,
  extractBasicFieldProps,
} from '../basic-field';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandProps,
} from '../command';
import { cn, ComponentAnatomy, defineStyleAnatomy } from '../core/styling';
import { mergeRefs } from '../core/utils';
import {
  extractInputPartProps,
  hiddenInputStyles,
  InputAddon,
  InputAnatomy,
  InputContainer,
  InputIcon,
  InputStyling,
} from '../input';
import { Popover } from '../popover';
import { uiText } from '../core/text';

/* -------------------------------------------------------------------------------------------------
 * Anatomy
 * -----------------------------------------------------------------------------------------------*/

export const ComboboxAnatomy = defineStyleAnatomy({
  root: cva(['UI-Combobox__root', 'justify-between h-auto'], {
    variants: {
      size: {
        sm: 'min-h-8 px-2 py-1 text-sm',
        md: 'min-h-10 px-3 py-2 ',
        lg: 'min-h-12 px-4 py-3 text-md',
      },
    },
    defaultVariants: {
      size: 'md',
    },
  }),
  popover: cva([
    'UI-Combobox__popover',
    'w-[--radix-popover-trigger-width] p-0',
  ]),
  checkIcon: cva([
    'UI-Combobox__checkIcon',
    'h-4 w-4',
    'data-[selected=true]:opacity-100 data-[selected=false]:opacity-0',
  ]),
  item: cva([
    'UI-Combobox__item',
    'flex gap-1 items-center flex-none truncate bg-gray-100 dark:bg-gray-800 px-2 pe-1 rounded-[--radius] max-w-96',
  ]),
  placeholder: cva(['UI-Combobox__placeholder', 'text-[--muted] truncate']),
  inputValuesContainer: cva([
    'UI-Combobox__inputValuesContainer',
    'grow flex overflow-hidden gap-2 flex-wrap',
  ]),
  chevronIcon: cva([
    'UI-Combobox__chevronIcon',
    'ms-2 h-4 w-4 shrink-0 opacity-50',
  ]),
  removeItemButton: cva([
    'UI-Badge__removeItemButton',
    'text-lg cursor-pointer transition ease-in hover:opacity-60',
  ]),
});

/* -------------------------------------------------------------------------------------------------
 * Combobox
 * -----------------------------------------------------------------------------------------------*/

export type ComboboxOption = {
  value: string;
  textValue?: string;
  label: React.ReactNode;
};

export type ComboboxProps = Omit<
  React.ComponentPropsWithRef<'button'>,
  'size' | 'value'
> &
  BasicFieldOptions &
  InputStyling &
  ComponentAnatomy<typeof ComboboxAnatomy> & {
    /**
     * The selected values
     */
    value?: string[];
    /**
     * Callback fired when the selected values change
     */
    onValueChange?: (value: string[]) => void;
    /**
     * Callback fired when the search input changes
     */
    onTextChange?: (value: string) => void;
    /**
     * Additional props for the command component
     */
    commandProps?: CommandProps;
    /**
     * The options to display in the dropdown
     */
    options: ComboboxOption[];
    /**
     * The message to display when there are no options
     */
    emptyMessage: React.ReactNode;
    /**
     * The placeholder text
     */
    placeholder?: string;
    /**
     * Allow multiple values to be selected
     */
    multiple?: boolean;
    /**
     * Default value when uncontrolled
     */
    defaultValue?: string[];
    /**
     * Ref to the input element
     */
    inputRef?: React.Ref<HTMLInputElement>;
    /** Opt in to explicit native keyboard activation on webOS. */
    webosFilter?: boolean;
    /**
     * Close the popover when an item is selected
     */
    keepOpenOnSelect?: boolean;
    /**
     * Maximum items
     */
    maxItems?: number;
    /**
     * Maximum selected values rendered as pills. Anything past the cap
     * collapses into a single count pill.
     */
    maxDisplayedItems?: number;
  };

/** A highlight no option has, which leaves the keys on the filter above them. */
const ON_FILTER = '\u0000filter';

export const Combobox = React.forwardRef<HTMLButtonElement, ComboboxProps>(
  (props, ref) => {
    const [props1, basicFieldProps] = extractBasicFieldProps<ComboboxProps>(
      props,
      React.useId()
    );

    const [
      {
        size,
        intent,
        leftAddon,
        leftIcon,
        rightAddon,
        rightIcon,
        className,
        popoverClass,
        checkIconClass,
        itemClass,
        placeholderClass,
        inputValuesContainerClass,
        chevronIconClass,
        removeItemButtonClass,
        /**/
        commandProps,
        options: rawOptions,
        emptyMessage,
        placeholder,
        value: controlledValue,
        onValueChange,
        onTextChange,
        multiple = false,
        defaultValue,
        inputRef,
        webosFilter,
        keepOpenOnSelect = true,
        maxItems,
        maxDisplayedItems,
        ...rest
      },
      {
        inputContainerProps,
        leftAddonProps,
        leftIconProps,
        rightAddonProps,
        rightIconProps,
      },
    ] = extractInputPartProps<ComboboxProps>({
      ...props1,
      size: props1.size ?? 'md',
      intent: props1.intent ?? 'basic',
      leftAddon: props1.leftAddon,
      leftIcon: props1.leftIcon,
      rightAddon: props1.rightAddon,
      rightIcon: props1.rightIcon,
    });

    const buttonRef = React.useRef<HTMLButtonElement>(null);

    const valueRef = React.useRef<string[]>(
      controlledValue || defaultValue || []
    );
    const [value, setValue] = React.useState<string[]>(
      controlledValue || defaultValue || []
    );

    const [open, setOpen] = React.useState(false);
    const [highlight, setHighlight] = React.useState(ON_FILTER);
    const onFilter = highlight === ON_FILTER || !highlight;

    const handleUpdateValue = React.useCallback((value: string[]) => {
      setValue(value);
      valueRef.current = value;
    }, []);

    React.useEffect(() => {
      if (
        controlledValue !== undefined &&
        !equal(controlledValue, valueRef.current)
      ) {
        handleUpdateValue(controlledValue);
      }
    }, [controlledValue]);

    const commitValue = (value: string[]) => {
      handleUpdateValue(value);
      onValueChange?.(value);
    };

    const counts: Record<string, number> = {};
    const options = rawOptions.map((option) => {
      const textValue =
        (option.textValue || option.value)?.trim() || uiText.unnamed;
      const label =
        typeof option.label === 'string'
          ? option.label?.trim() || uiText.unnamed
          : option.label;
      counts[textValue] = (counts[textValue] || 0) + 1;
      return {
        ...option,
        label:
          counts[textValue] > 1 ? `${label} (${counts[textValue]})` : label,
        textValue:
          counts[textValue] > 1
            ? `${textValue} (${counts[textValue]})`
            : textValue,
      };
    });

    const selectedOptions = options.filter((option) =>
      value.includes(option.value)
    );

    const openList = (next: boolean) => {
      if (next) setHighlight(ON_FILTER);
      setOpen(next);
    };

    const maxReached =
      multiple && typeof maxItems === 'number' && value.length >= maxItems;

    const displayedOptions =
      multiple && typeof maxDisplayedItems === 'number'
        ? selectedOptions.slice(0, Math.max(0, maxDisplayedItems))
        : selectedOptions;
    const hiddenCount = selectedOptions.length - displayedOptions.length;

    const selectedValues =
      !!value.length && !!selectedOptions.length ? (
        multiple ? (
          <>
            {displayedOptions.map((option) => (
              <div
                key={option.value}
                className={cn(ComboboxAnatomy.item(), itemClass)}
              >
                <span className="truncate">
                  {option.textValue || option.value}
                </span>
                <span
                  className={cn(
                    ComboboxAnatomy.removeItemButton(),
                    'rounded-full',
                    removeItemButtonClass
                  )}
                  onClick={(e) => {
                    e.preventDefault();
                    commitValue(value.filter((v) => v !== option.value));
                    setOpen(false);
                  }}
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 16 16"
                    width="16"
                    height="16"
                    fill="currentColor"
                  >
                    <path d="M3.72 3.72a.75.75 0 0 1 1.06 0L8 6.94l3.22-3.22a.749.749 0 0 1 1.275.326.749.749 0 0 1-.215.734L9.06 8l3.22 3.22a.749.749 0 0 1-.326 1.275.749.749 0 0 1-.734-.215L8 9.06l-3.22 3.22a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042L6.94 8 3.72 4.78a.75.75 0 0 1 0-1.06Z"></path>
                  </svg>
                </span>
              </div>
            ))}
            {hiddenCount > 0 && (
              <div
                className={cn(
                  ComboboxAnatomy.item(),
                  'text-[--muted] pe-2',
                  itemClass
                )}
              >
                +{hiddenCount} more
              </div>
            )}
          </>
        ) : (
          <span className="truncate">{selectedOptions[0].label}</span>
        )
      ) : (
        <span className={cn(ComboboxAnatomy.placeholder(), placeholderClass)}>
          {placeholder}
        </span>
      );

    return (
      <BasicField {...basicFieldProps}>
        <InputContainer {...inputContainerProps}>
          <InputAddon {...leftAddonProps} />
          <InputIcon {...leftIconProps} />

          <Popover
            open={open}
            onOpenChange={openList}
            // Opened from keys, focus moves into the list; a pointer or touch keeps it.
            onOpenAutoFocus={(e) => {
              if (!buttonRef.current?.matches(':focus-visible'))
                e.preventDefault();
            }}
            className={cn(ComboboxAnatomy.popover(), popoverClass)}
            trigger={
              <button
                ref={mergeRefs([buttonRef, ref])}
                id={basicFieldProps.id}
                role="combobox"
                aria-expanded={open}
                className={cn(
                  InputAnatomy.root({
                    size,
                    intent,
                    hasError: !!basicFieldProps.error,
                    isDisabled: !!basicFieldProps.disabled,
                    isReadonly: !!basicFieldProps.readonly,
                    hasRightAddon: !!rightAddon,
                    hasRightIcon: !!rightIcon,
                    hasLeftAddon: !!leftAddon,
                    hasLeftIcon: !!leftIcon,
                  }),
                  ComboboxAnatomy.root({
                    size,
                  }),
                  className
                )}
                {...rest}
              >
                <div className={cn(ComboboxAnatomy.inputValuesContainer())}>
                  {selectedValues}
                </div>
                <div className="flex items-center">
                  {!!value.length && !!selectedOptions.length && !multiple && (
                    <span
                      className={cn(
                        ComboboxAnatomy.removeItemButton(),
                        removeItemButtonClass
                      )}
                      onClick={(e) => {
                        e.preventDefault();
                        commitValue([]);
                        setOpen(keepOpenOnSelect);
                      }}
                    >
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 16 16"
                        width="16"
                        height="16"
                        fill="currentColor"
                      >
                        <path d="M3.72 3.72a.75.75 0 0 1 1.06 0L8 6.94l3.22-3.22a.749.749 0 0 1 1.275.326.749.749 0 0 1-.215.734L9.06 8l3.22 3.22a.749.749 0 0 1-.326 1.275.749.749 0 0 1-.734-.215L8 9.06l-3.22 3.22a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042L6.94 8 3.72 4.78a.75.75 0 0 1 0-1.06Z"></path>
                      </svg>
                    </span>
                  )}
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className={cn(
                      ComboboxAnatomy.chevronIcon(),
                      chevronIconClass
                    )}
                  >
                    <path d="m7 15 5 5 5-5" />
                    <path d="m7 9 5-5 5 5" />
                  </svg>
                </div>
              </button>
            }
          >
            <Command
              inputContainerClass="py-1"
              value={highlight}
              onValueChange={setHighlight}
              onKeyDown={(e) => {
                const root = e.currentTarget;
                const items = [
                  ...root.querySelectorAll<HTMLElement>(
                    '[cmdk-item]:not([aria-disabled="true"])'
                  ),
                ];
                if (e.key === 'ArrowDown' && onFilter) {
                  const chosen = selectedOptions[0]?.textValue;
                  if (!items.some((i) => i.dataset.value === chosen)) return;
                  e.preventDefault();
                  setHighlight(chosen!);
                  requestAnimationFrame(() =>
                    root
                      .querySelector('[cmdk-item][data-selected="true"]')
                      ?.scrollIntoView({ block: 'nearest' })
                  );
                } else if (e.key === 'ArrowUp') {
                  if (onFilter) e.preventDefault();
                  else if (items[0]?.dataset.value === highlight) {
                    e.preventDefault();
                    setHighlight(ON_FILTER);
                  }
                }
              }}
              {...commandProps}
            >
              <CommandInput
                containerProps={{
                  'data-on-filter': onFilter || undefined,
                  'data-webos-filter': webosFilter || undefined,
                }}
                placeholder={placeholder}
                readOnly={webosFilter || undefined}
                onValueChange={onTextChange}
              />
              <CommandList>
                <CommandEmpty>{emptyMessage}</CommandEmpty>
                <CommandGroup>
                  {options.map((option) => {
                    const isDisabled =
                      maxReached && !value.includes(option.value);
                    return (
                      <CommandItem
                        key={option.value}
                        value={option.textValue || option.value}
                        disabled={isDisabled}
                        className={cn(
                          isDisabled &&
                            'opacity-50 cursor-not-allowed pointer-events-none'
                        )}
                        onSelect={(currentValue: string) => {
                          const _option = options.find(
                            (n) =>
                              (n.textValue || n.value).toLowerCase() ===
                              currentValue.toLowerCase()
                          );
                          if (_option) {
                            if (!multiple) {
                              commitValue(
                                value.includes(_option.value)
                                  ? []
                                  : [_option.value]
                              );
                            } else {
                              commitValue(
                                !value.includes(_option.value)
                                  ? [...value, _option.value]
                                  : value.filter((v) => v !== _option.value)
                              );
                            }
                          }
                          setOpen(keepOpenOnSelect);
                        }}
                        leftIcon={
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className={cn(
                              ComboboxAnatomy.checkIcon(),
                              checkIconClass
                            )}
                            data-selected={value.includes(option.value)}
                          >
                            <path d="M20 6 9 17l-5-5" />
                          </svg>
                        }
                      >
                        {option.label}
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              </CommandList>
            </Command>
          </Popover>

          <input
            ref={inputRef}
            type="text"
            name={basicFieldProps.name}
            className={hiddenInputStyles}
            value={
              basicFieldProps.required
                ? !!value.length
                  ? JSON.stringify(value)
                  : ''
                : JSON.stringify(value)
            }
            aria-hidden="true"
            required={basicFieldProps.required}
            tabIndex={-1}
            onChange={() => {}}
            onFocusCapture={() => buttonRef.current?.focus()}
          />

          <InputAddon {...rightAddonProps} />
          <InputIcon {...rightIconProps} />
        </InputContainer>
      </BasicField>
    );
  }
);

Combobox.displayName = 'Combobox';
