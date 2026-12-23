import './Choices.css';

// A list of radio buttons or checkboxes with full-size touch areas.
export function Choices({ name, options, value, onChange, several = false }) {
  const picked = several ? value : [value];
  return options.map((option) => (
    <label key={option.key} className="choice">
      <input
        type={several ? 'checkbox' : 'radio'}
        name={name}
        checked={picked.includes(option.key)}
        onChange={(event) => {
          if (!several) onChange(option.key);
          else if (event.target.checked) onChange([...value, option.key]);
          else onChange(value.filter((key) => key !== option.key));
        }}
      />
      {option.name}
    </label>
  ));
}
