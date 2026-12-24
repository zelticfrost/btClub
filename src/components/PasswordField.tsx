import { useEffect, useRef, useState } from 'react'

interface Props {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  isNew?: boolean  // choosing a new password rather than entering the current one
}

/** Password input with a Show/Hide button. Starts hidden, and hides again when its form is submitted. */
export default function PasswordField({ value, onChange, placeholder = 'Password', isNew = false }: Props) {
  const [show, setShow] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const form = input.current?.form
    const hide = () => setShow(false)
    form?.addEventListener('submit', hide)
    return () => form?.removeEventListener('submit', hide)
  }, [])
  return (
    <div className="password">
      <input ref={input} type={show ? 'text' : 'password'} placeholder={placeholder} aria-label={placeholder}
        autoComplete={isNew ? 'new-password' : 'current-password'} minLength={isNew ? 8 : undefined}
        autoCapitalize="none" autoCorrect="off" spellCheck={false}
        value={value} onChange={e => onChange(e.target.value)} required />
      <button type="button" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(v => !v)}>{show ? 'Hide' : 'Show'}</button>
    </div>
  )
}
