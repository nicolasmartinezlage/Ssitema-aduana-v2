
import React, { useEffect, useState } from 'react';

interface ToastProps {
    message: string;
    type: 'success' | 'error' | 'warning';
    onClose: () => void;
}

const Toast: React.FC<ToastProps> = ({ message, type, onClose }) => {
    const [visible, setVisible] = useState(false);

    useEffect(() => {
        setVisible(true);
        const timer = setTimeout(() => {
            setVisible(false);
            // Allow time for fade out animation before calling onClose
            setTimeout(onClose, 300); 
        }, 3000);

        return () => clearTimeout(timer);
    }, [message, type, onClose]);

    let backgroundColor = 'var(--color-field)';
    let textColor = 'var(--color-text-primary)';

    switch(type) {
        case 'success':
            backgroundColor = 'var(--color-success)';
            textColor = 'var(--color-secondary)';
            break;
        case 'error':
            backgroundColor = 'var(--color-error)';
            textColor = 'var(--color-text-secondary)';
            break;
        case 'warning':
            backgroundColor = 'var(--color-primary)';
            textColor = 'var(--color-secondary)';
            break;
    }

    const style = {
      backgroundColor,
      color: textColor,
      zIndex: 1000
    };

    return (
        <div 
            className={`fixed bottom-5 right-5 py-3 px-6 rounded-lg shadow-lg transition-opacity duration-300 ${visible ? 'opacity-100' : 'opacity-0'}`}
            style={style}
        >
            <p className="font-semibold">{message}</p>
        </div>
    );
};

export default Toast;