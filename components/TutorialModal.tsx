
import React, { useState } from 'react';
import { UploadIcon, HistoryIcon, MagicWandIcon, SplitIcon, SplitQuantityIcon } from './Icons';

interface TutorialModalProps {
    isOpen: boolean;
    onClose: () => void;
}

const TutorialModal: React.FC<TutorialModalProps> = ({ isOpen, onClose }) => {
    const [activeTab, setActiveTab] = useState<'intro' | 'config' | 'upload' | 'review' | 'tips'>('intro');

    if (!isOpen) return null;

    const tabs = [
        { id: 'intro', label: 'Inicio Rápido' },
        { id: 'config', label: '1. Configuración' },
        { id: 'upload', label: '2. Subida y Análisis' },
        { id: 'review', label: '3. Revisión y SIM' },
        { id: 'tips', label: 'Tips Pro' },
    ];

    return (
        <div 
            className="fixed inset-0 bg-black bg-opacity-80 flex items-center justify-center z-50 p-4 backdrop-blur-sm"
            onClick={onClose}
        >
            <div 
                className="bg-gray-900 border-2 rounded-xl shadow-2xl flex flex-col w-full max-w-4xl h-[80vh] overflow-hidden"
                style={{ borderColor: 'var(--color-primary)' }}
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="flex justify-between items-center p-4 border-b bg-gray-800" style={{ borderColor: 'var(--color-primary)' }}>
                    <h2 className="text-xl font-bold text-white flex items-center gap-2">
                        <span className="text-2xl">🎓</span> Centro de Ayuda y Tutoriales
                    </h2>
                    <button 
                        onClick={onClose} 
                        className="text-2xl font-bold text-gray-400 hover:text-white transition-colors"
                    >
                        &times;
                    </button>
                </div>

                {/* Body */}
                <div className="flex flex-grow overflow-hidden">
                    {/* Sidebar Navigation */}
                    <div className="w-1/4 bg-gray-800 border-r border-gray-700 overflow-y-auto">
                        <nav className="p-2 space-y-1">
                            {tabs.map((tab) => (
                                <button
                                    key={tab.id}
                                    onClick={() => setActiveTab(tab.id as any)}
                                    className={`w-full text-left px-4 py-3 rounded-lg text-sm font-medium transition-all ${
                                        activeTab === tab.id 
                                            ? 'bg-gray-700 text-white border-l-4' 
                                            : 'text-gray-400 hover:bg-gray-700 hover:text-gray-200'
                                    }`}
                                    style={{ borderColor: activeTab === tab.id ? 'var(--color-primary)' : 'transparent' }}
                                >
                                    {tab.label}
                                </button>
                            ))}
                        </nav>
                    </div>

                    {/* Content Area */}
                    <div className="w-3/4 p-8 overflow-y-auto bg-gray-900 text-gray-200 custom-scrollbar">
                        {activeTab === 'intro' && (
                            <div className="space-y-6">
                                <h3 className="text-2xl font-bold" style={{ color: 'var(--color-primary)' }}>Bienvenido al Sistema de Gestión de Aduana</h3>
                                <p>Esta aplicación utiliza Inteligencia Artificial para automatizar la carga de facturas comerciales al Sistema Malvina (SIM).</p>
                                
                                <div className="grid grid-cols-3 gap-4 mt-8">
                                    <div className="bg-gray-800 p-4 rounded-lg border border-gray-700 text-center">
                                        <div className="text-3xl mb-2">📂</div>
                                        <h4 className="font-bold text-white">1. Configura</h4>
                                        <p className="text-xs mt-2 text-gray-400">Carga el Nomenclador y tu Historial para que la IA aprenda.</p>
                                    </div>
                                    <div className="bg-gray-800 p-4 rounded-lg border border-gray-700 text-center">
                                        <div className="text-3xl mb-2">⚡</div>
                                        <h4 className="font-bold text-white">2. Analiza</h4>
                                        <p className="text-xs mt-2 text-gray-400">Sube tus PDFs. La IA extraerá datos y clasificará items automáticamente.</p>
                                    </div>
                                    <div className="bg-gray-800 p-4 rounded-lg border border-gray-700 text-center">
                                        <div className="text-3xl mb-2">📋</div>
                                        <h4 className="font-bold text-white">3. Exporta</h4>
                                        <p className="text-xs mt-2 text-gray-400">Revisa, valida y copia los datos listos para el SIM o Excel.</p>
                                    </div>
                                </div>
                            </div>
                        )}

                        {activeTab === 'config' && (
                            <div className="space-y-6">
                                <h3 className="text-2xl font-bold text-white">Paso 1: Configuración de Datos</h3>
                                <p>Antes de analizar facturas, la app necesita contexto. Esto se hace una sola vez (o cuando quieras actualizar).</p>
                                
                                <div className="space-y-4">
                                    <div className="flex gap-4 items-start">
                                        <div className="p-2 bg-gray-800 rounded text-xl">🏛️</div>
                                        <div>
                                            <h4 className="font-bold text-white">Nomenclador Oficial</h4>
                                            <p className="text-sm">La aplicación ya viene con un Nomenclador base pre-cargado. Puedes subir un archivo Excel o JSON con las posiciones arancelarias (NCM) válidas para actualizarlo o ampliarlo.</p>
                                        </div>
                                    </div>
                                    <div className="flex gap-4 items-start">
                                        <div className="p-2 bg-gray-800 rounded text-xl"><HistoryIcon className="w-6 h-6"/></div>
                                        <div>
                                            <h4 className="font-bold text-white">Base de Conocimiento / Historial (Muy Recomendado)</h4>
                                            <p className="text-sm">Sube tus oficializaciones anteriores (Excel con Descripción y NCM). <br/>
                                            <strong>¿Por qué?</strong> La IA usará estos datos para "recordar" cómo clasificaste productos similares en el pasado ("Búsqueda Semántica").</p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}

                        {activeTab === 'upload' && (
                            <div className="space-y-6">
                                <h3 className="text-2xl font-bold text-white">Paso 2: Subida y Análisis</h3>
                                
                                <ul className="list-disc pl-5 space-y-2 text-sm">
                                    <li>Puedes arrastrar <strong>múltiples archivos</strong> a la vez (PDF, Imágenes, Excel).</li>
                                    <li>La IA procesará cada archivo, extraerá cabeceras (FOB, Flete, Seguro) y líneas de items.</li>
                                    <li>Intentará agrupar items idénticos automáticamente.</li>
                                </ul>

                                <div className="bg-yellow-900 bg-opacity-20 border border-yellow-700 p-4 rounded-lg mt-4">
                                    <h4 className="font-bold text-yellow-500 mb-1">⚠️ Límite de Cuota de IA</h4>
                                    <p className="text-xs">
                                        Si ves un aviso de "Advertencia", significa que el modelo más potente (Pro) estaba ocupado y la app cambió automáticamente al modelo rápido (Flash). Revisa los datos con más atención en este caso.
                                    </p>
                                </div>
                            </div>
                        )}

                        {activeTab === 'review' && (
                            <div className="space-y-6">
                                <h3 className="text-2xl font-bold text-white">Paso 3: Revisión y Exportación</h3>
                                <p className="text-sm">Aquí es donde ocurre la magia. Tienes una vista estilo "Hoja de Trabajo".</p>

                                <div className="space-y-4 text-sm">
                                    <div className="border-l-4 border-green-500 pl-4 py-1">
                                        <h4 className="font-bold text-white">Semáforo de Confianza</h4>
                                        <p>Cada NCM sugerida tiene un puntaje. <br/>
                                        <span className="text-green-400 font-bold">Verde (&gt;90%):</span> Coincidencia exacta con tu historial.<br/>
                                        <span className="text-yellow-400 font-bold">Amarillo:</span> Sugerencia basada en IA o Nomenclador.<br/>
                                        <span className="text-red-400 font-bold">Rojo:</span> Revisar manualmente.</p>
                                    </div>

                                    <div className="border-l-4 border-blue-500 pl-4 py-1">
                                        <h4 className="font-bold text-white">Validación</h4>
                                        <p>Si una celda tiene borde rojo, hay un error (formato NCM inválido, falta país de origen, etc.). Usa el botón "Validar Todo" para ver un resumen.</p>
                                    </div>

                                    <div className="border-l-4 border-yellow-500 pl-4 py-1">
                                        <h4 className="font-bold text-white">Copia para SIM (AHK)</h4>
                                        <p>El botón "Copiar para SIM" genera un texto especial formateado. Puedes usar un script de AutoHotkey para pegar estos datos automáticamente en el Sistema Malvina.</p>
                                    </div>
                                </div>
                            </div>
                        )}

                        {activeTab === 'tips' && (
                            <div className="space-y-6">
                                <h3 className="text-2xl font-bold text-white">Tips para Usuarios Avanzados</h3>
                                
                                <div className="grid grid-cols-2 gap-4">
                                    <div className="bg-gray-800 p-4 rounded-lg">
                                        <div className="flex items-center gap-2 mb-2 font-bold text-white">
                                            <span>◫</span> Vista Dividida
                                        </div>
                                        <p className="text-xs">
                                            Activa la "Vista Dividida" en la barra superior para ver el PDF original a la izquierda y el formulario a la derecha. Ideal para monitores grandes.
                                        </p>
                                    </div>

                                    <div className="bg-gray-800 p-4 rounded-lg">
                                        <div className="flex items-center gap-2 mb-2 font-bold text-white">
                                            <MagicWandIcon className="w-5 h-5"/> Reclasificación IA
                                        </div>
                                        <p className="text-xs">
                                            ¿La IA se equivocó? Haz clic en la varita mágica junto a un subitem para pedirle a la IA que re-evalúe solo ese producto buscando de nuevo en tu base.
                                        </p>
                                    </div>

                                    <div className="bg-gray-800 p-4 rounded-lg">
                                        <div className="flex items-center gap-2 mb-2 font-bold text-white">
                                            <SplitQuantityIcon className="w-5 h-5"/> Dividir Cantidad
                                        </div>
                                        <p className="text-xs">
                                            Si necesitas separar una línea en dos (ej. para asignarles distinto NCM), usa el botón de dividir. Calculará el FOB proporcional automáticamente.
                                        </p>
                                    </div>

                                    <div className="bg-gray-800 p-4 rounded-lg">
                                        <div className="flex items-center gap-2 mb-2 font-bold text-white">
                                            <span>🧮</span> Asistente de Cálculo
                                        </div>
                                        <p className="text-xs">
                                            Usa el botón "Asistente de Cálculo" arriba a la derecha. Ingresa el total de la factura y el Incoterm, y la app desglosará el FOB y los Ajustes/Gastos correctamente.
                                        </p>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                {/* Footer */}
                <div className="p-4 border-t bg-gray-800 flex justify-end" style={{ borderColor: 'var(--color-primary)' }}>
                    <button 
                        onClick={onClose}
                        className="font-bold py-2 px-6 rounded-md transition-transform hover:scale-105"
                        style={{ backgroundColor: 'var(--color-primary)', color: 'var(--color-button-text)' }}
                    >
                        Entendido, ¡vamos a trabajar!
                    </button>
                </div>
            </div>
        </div>
    );
};

export default TutorialModal;
