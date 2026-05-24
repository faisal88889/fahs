import { useState, useRef, ChangeEvent, ReactNode } from 'react';
import { GoogleGenAI, Type } from '@google/genai';
import { Upload, Camera, FileText, CheckCircle, AlertCircle, RefreshCw, Loader2, ShieldCheck, ScanFace, Check } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

// Initialize Gemini API
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

type DocumentData = {
  documentType: 'Passport' | 'Residency Permit' | 'National ID' | 'Unknown';
  documentNumber: string;
  fullName: string;
  nationality: string;
  dateOfBirth: string;
  expiryDate: string;
  isExpired: boolean;
  hasMRZ: boolean;
  isAuthentic: boolean;
  authenticityScore: number;
  confidence: number;
};

type BiometricData = {
  isMatch: boolean;
  matchScore: number;
  isLive: boolean;
  livenessScore: number;
};

export default function App() {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [docImage, setDocImage] = useState<{ data: string; mime: string } | null>(null);
  const [selfieImage, setSelfieImage] = useState<{ data: string; mime: string } | null>(null);
  
  const [isProcessing, setIsProcessing] = useState(false);
  const [docResult, setDocResult] = useState<DocumentData | null>(null);
  const [bioResult, setBioResult] = useState<BiometricData | null>(null);
  const [error, setError] = useState<string | null>(null);
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  const selfieInputRef = useRef<HTMLInputElement>(null);

  const handleDocUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      const base64String = reader.result as string;
      setDocImage({ data: base64String, mime: file.type });
      processDocument(base64String, file.type);
    };
    reader.readAsDataURL(file);
  };

  const handleSelfieUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      const base64String = reader.result as string;
      setSelfieImage({ data: base64String, mime: file.type });
      processBiometrics(base64String, file.type);
    };
    reader.readAsDataURL(file);
  };

  const processDocument = async (base64Image: string, mimeType: string) => {
    setIsProcessing(true);
    setError(null);
    try {
      const base64Data = base64Image.split(',')[1];
      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: [
          { inlineData: { data: base64Data, mimeType } },
          { text: `Analyze this image of an official document (Passport, Residency Permit/Iqama, or National ID). 
            Extract the information and return it in JSON format. 
            If the image is not a valid document, return documentType as 'Unknown'.
            Simulate document authentication: check for visible security features (holograms, microprints, tampering) and provide an isAuthentic boolean and authenticityScore (0-100).
            Check if a Machine Readable Zone (MRZ) is present.
            Today's date is ${new Date().toISOString().split('T')[0]}. Use this to determine if the document is expired.` },
        ],
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              documentType: { type: Type.STRING, description: "'Passport', 'Residency Permit', 'National ID', or 'Unknown'" },
              documentNumber: { type: Type.STRING },
              fullName: { type: Type.STRING },
              nationality: { type: Type.STRING },
              dateOfBirth: { type: Type.STRING },
              expiryDate: { type: Type.STRING },
              isExpired: { type: Type.BOOLEAN },
              hasMRZ: { type: Type.BOOLEAN },
              isAuthentic: { type: Type.BOOLEAN },
              authenticityScore: { type: Type.NUMBER },
              confidence: { type: Type.NUMBER },
            },
            required: ["documentType", "documentNumber", "fullName", "nationality", "dateOfBirth", "expiryDate", "isExpired", "hasMRZ", "isAuthentic", "authenticityScore", "confidence"],
          },
        },
      });

      if (response.text) {
        const data = JSON.parse(response.text) as DocumentData;
        setDocResult(data);
        if (data.documentType !== 'Unknown') {
          setStep(2);
        } else {
          setError("لم يتم التعرف على الوثيقة. يرجى التأكد من وضوح الصورة.");
        }
      } else {
        throw new Error("No text returned");
      }
    } catch (err) {
      console.error(err);
      setError("حدث خطأ أثناء فحص الوثيقة.");
    } finally {
      setIsProcessing(false);
    }
  };

  const processBiometrics = async (selfieBase64: string, selfieMime: string) => {
    if (!docImage) return;
    setIsProcessing(true);
    setError(null);
    try {
      const docBase64Data = docImage.data.split(',')[1];
      const selfieBase64Data = selfieBase64.split(',')[1];

      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: [
          { inlineData: { data: docBase64Data, mimeType: docImage.mime } },
          { inlineData: { data: selfieBase64Data, mimeType: selfieMime } },
          { text: `Image 1 is an ID document. Image 2 is a selfie. 
            Perform Biometric Matching and Liveness Detection:
            1. Compare the face in the selfie with the face on the ID document. Are they the same person?
            2. Analyze the selfie for liveness (does it look like a real 3D human face, not a photo of a photo or a screen?).
            Return the results in JSON format.` },
        ],
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              isMatch: { type: Type.BOOLEAN, description: "True if faces match" },
              matchScore: { type: Type.NUMBER, description: "0-100 score of facial similarity" },
              isLive: { type: Type.BOOLEAN, description: "True if the selfie appears to be a live person" },
              livenessScore: { type: Type.NUMBER, description: "0-100 score of liveness confidence" },
            },
            required: ["isMatch", "matchScore", "isLive", "livenessScore"],
          },
        },
      });

      if (response.text) {
        const data = JSON.parse(response.text) as BiometricData;
        setBioResult(data);
        setStep(3);
      } else {
        throw new Error("No text returned");
      }
    } catch (err) {
      console.error(err);
      setError("حدث خطأ أثناء المطابقة الحيوية.");
    } finally {
      setIsProcessing(false);
    }
  };

  const resetProcess = () => {
    setStep(1);
    setDocImage(null);
    setSelfieImage(null);
    setDocResult(null);
    setBioResult(null);
    setError(null);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans" dir="rtl">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="bg-indigo-600 p-2 rounded-lg">
              <ShieldCheck className="w-6 h-6 text-white" />
            </div>
            <h1 className="text-xl font-semibold tracking-tight">نظام التحقق من الهوية الرقمية (eKYC)</h1>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="space-y-8">
          
          {/* Stepper */}
          <div className="mb-8">
            <div className="flex items-center justify-between relative">
              <div className="absolute left-0 right-0 top-1/2 h-0.5 bg-slate-200 -z-10"></div>
              <div className="absolute right-0 top-1/2 h-0.5 bg-indigo-600 -z-10 transition-all duration-500" style={{ width: step === 1 ? '0%' : step === 2 ? '50%' : '100%' }}></div>
              
              <StepIndicator currentStep={step} stepNumber={1} title="فحص الوثيقة" icon={<FileText className="w-5 h-5" />} />
              <StepIndicator currentStep={step} stepNumber={2} title="التحقق الحيوي" icon={<ScanFace className="w-5 h-5" />} />
              <StepIndicator currentStep={step} stepNumber={3} title="التقرير النهائي" icon={<CheckCircle className="w-5 h-5" />} />
            </div>
          </div>

          {/* Main Content Area */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
            <AnimatePresence mode="wait">
              
              {/* STEP 1: Document Upload */}
              {step === 1 && (
                <motion.div
                  key="step1"
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 20 }}
                  className="p-8 sm:p-12"
                >
                  <div className="text-center mb-8">
                    <h2 className="text-2xl font-bold text-slate-900 mb-2">التقاط صورة الوثيقة</h2>
                    <p className="text-slate-500">يرجى تصوير جواز السفر أو الإقامة. سيقوم النظام باستخراج البيانات والتحقق من صحة المستند (Document Authentication).</p>
                  </div>

                  <div className="max-w-sm mx-auto space-y-6">
                    <div className="w-24 h-24 bg-indigo-50 rounded-full flex items-center justify-center mx-auto">
                      <FileText className="w-10 h-10 text-indigo-600" />
                    </div>
                    
                    <div className="space-y-4">
                      <button
                        onClick={() => fileInputRef.current?.click()}
                        disabled={isProcessing}
                        className="w-full flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-3 rounded-xl font-medium transition-colors disabled:opacity-50"
                      >
                        {isProcessing ? <Loader2 className="w-5 h-5 animate-spin" /> : <Upload className="w-5 h-5" />}
                        <span>{isProcessing ? 'جاري التحليل...' : 'رفع صورة الوثيقة'}</span>
                      </button>
                      
                      <div className="relative">
                        <div className="absolute inset-0 flex items-center">
                          <div className="w-full border-t border-slate-200"></div>
                        </div>
                        <div className="relative flex justify-center text-sm">
                          <span className="px-2 bg-white text-slate-500">أو</span>
                        </div>
                      </div>

                      <button
                        onClick={() => {
                          if (fileInputRef.current) {
                            fileInputRef.current.setAttribute('capture', 'environment');
                            fileInputRef.current.click();
                            fileInputRef.current.removeAttribute('capture');
                          }
                        }}
                        disabled={isProcessing}
                        className="w-full flex items-center justify-center gap-2 bg-white border-2 border-slate-200 hover:border-indigo-600 hover:text-indigo-600 text-slate-700 px-6 py-3 rounded-xl font-medium transition-colors disabled:opacity-50"
                      >
                        <Camera className="w-5 h-5" />
                        <span>التقاط صورة بالكاميرا</span>
                      </button>
                    </div>

                    <input
                      type="file"
                      ref={fileInputRef}
                      onChange={handleDocUpload}
                      accept="image/*"
                      className="hidden"
                    />
                    
                    {error && (
                      <div className="mt-4 p-3 bg-red-50 text-red-700 rounded-lg text-sm text-center">
                        {error}
                      </div>
                    )}
                  </div>
                </motion.div>
              )}

              {/* STEP 2: Selfie / Liveness */}
              {step === 2 && (
                <motion.div
                  key="step2"
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 20 }}
                  className="p-8 sm:p-12"
                >
                  <div className="text-center mb-8">
                    <h2 className="text-2xl font-bold text-slate-900 mb-2">التحقق الحيوي (Liveness Detection)</h2>
                    <p className="text-slate-500">يرجى التقاط صورة شخصية (سيلفي) للتأكد من هويتك ومطابقتها مع صورة الوثيقة.</p>
                  </div>

                  <div className="max-w-sm mx-auto space-y-6">
                    <div className="w-24 h-24 bg-indigo-50 rounded-full flex items-center justify-center mx-auto">
                      <ScanFace className="w-10 h-10 text-indigo-600" />
                    </div>
                    
                    <div className="space-y-4">
                      <button
                        onClick={() => {
                          if (selfieInputRef.current) {
                            selfieInputRef.current.setAttribute('capture', 'user');
                            selfieInputRef.current.click();
                            selfieInputRef.current.removeAttribute('capture');
                          }
                        }}
                        disabled={isProcessing}
                        className="w-full flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-3 rounded-xl font-medium transition-colors disabled:opacity-50"
                      >
                        {isProcessing ? <Loader2 className="w-5 h-5 animate-spin" /> : <Camera className="w-5 h-5" />}
                        <span>{isProcessing ? 'جاري المطابقة...' : 'التقاط سيلفي'}</span>
                      </button>

                      <button
                        onClick={() => selfieInputRef.current?.click()}
                        disabled={isProcessing}
                        className="w-full flex items-center justify-center gap-2 bg-white border-2 border-slate-200 hover:border-indigo-600 hover:text-indigo-600 text-slate-700 px-6 py-3 rounded-xl font-medium transition-colors disabled:opacity-50"
                      >
                        <Upload className="w-5 h-5" />
                        <span>رفع صورة شخصية</span>
                      </button>
                    </div>

                    <input
                      type="file"
                      ref={selfieInputRef}
                      onChange={handleSelfieUpload}
                      accept="image/*"
                      className="hidden"
                    />
                    
                    {error && (
                      <div className="mt-4 p-3 bg-red-50 text-red-700 rounded-lg text-sm text-center">
                        {error}
                      </div>
                    )}
                  </div>
                </motion.div>
              )}

              {/* STEP 3: Results */}
              {step === 3 && docResult && bioResult && (
                <motion.div
                  key="step3"
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  className="p-6 sm:p-8"
                >
                  <div className="flex items-center justify-between mb-8">
                    <h2 className="text-2xl font-bold text-slate-900">التقرير النهائي للتحقق (eKYC)</h2>
                    <div className={`px-4 py-2 rounded-full text-sm font-bold flex items-center gap-2 ${
                      docResult.isAuthentic && bioResult.isMatch && bioResult.isLive && !docResult.isExpired
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-red-100 text-red-800'
                    }`}>
                      {docResult.isAuthentic && bioResult.isMatch && bioResult.isLive && !docResult.isExpired ? (
                        <><CheckCircle className="w-5 h-5" /> <span>تم التحقق بنجاح</span></>
                      ) : (
                        <><AlertCircle className="w-5 h-5" /> <span>فشل التحقق</span></>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    {/* Document Data */}
                    <div className="space-y-6">
                      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                        <FileText className="w-5 h-5 text-indigo-600" />
                        <h3 className="text-lg font-semibold text-slate-800">بيانات الوثيقة المستخرجة</h3>
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <DataField label="نوع الوثيقة" value={docResult.documentType} />
                        <DataField label="رقم الوثيقة" value={docResult.documentNumber} />
                        <DataField label="الاسم الكامل" value={docResult.fullName} className="col-span-2" />
                        <DataField label="الجنسية" value={docResult.nationality} />
                        <DataField label="تاريخ الميلاد" value={docResult.dateOfBirth} dir="ltr" />
                        <DataField label="تاريخ الانتهاء" value={docResult.expiryDate} dir="ltr" />
                        <DataField label="حالة الصلاحية" value={docResult.isExpired ? 'منتهية' : 'صالحة'} 
                          valueClass={docResult.isExpired ? 'text-red-600' : 'text-emerald-600'} />
                      </div>
                    </div>

                    {/* Security & Biometrics */}
                    <div className="space-y-6">
                      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                        <ShieldCheck className="w-5 h-5 text-indigo-600" />
                        <h3 className="text-lg font-semibold text-slate-800">الفحص الأمني والحيوي</h3>
                      </div>
                      
                      <div className="space-y-4">
                        <StatusRow 
                          label="أصالة الوثيقة (Document Authentication)" 
                          status={docResult.isAuthentic} 
                          score={docResult.authenticityScore} 
                          desc="فحص العلامات الأمنية والتلاعب الرقمي"
                        />
                        <StatusRow 
                          label="المنطقة المقروءة آلياً (MRZ)" 
                          status={docResult.hasMRZ} 
                          desc="التحقق من وجود وقراءة كود MRZ"
                        />
                        <StatusRow 
                          label="المطابقة البيومترية (Facial Match)" 
                          status={bioResult.isMatch} 
                          score={bioResult.matchScore} 
                          desc="مطابقة صورة السيلفي مع صورة الوثيقة"
                        />
                        <StatusRow 
                          label="كشف الحيوية (Liveness Detection)" 
                          status={bioResult.isLive} 
                          score={bioResult.livenessScore} 
                          desc="التأكد من أن الشخص حي وليس صورة مطبوعة"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="mt-10 flex justify-center">
                    <button
                      onClick={resetProcess}
                      className="flex items-center gap-2 bg-slate-100 hover:bg-slate-200 text-slate-700 px-6 py-3 rounded-xl font-medium transition-colors"
                    >
                      <RefreshCw className="w-5 h-5" />
                      <span>إجراء فحص جديد</span>
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </main>
    </div>
  );
}

function StepIndicator({ currentStep, stepNumber, title, icon }: { currentStep: number, stepNumber: number, title: string, icon: ReactNode }) {
  const isActive = currentStep >= stepNumber;
  const isCompleted = currentStep > stepNumber;
  
  return (
    <div className="flex flex-col items-center gap-2 relative z-10 bg-slate-50 px-2">
      <div className={`w-12 h-12 rounded-full flex items-center justify-center border-4 transition-colors duration-300 ${
        isActive 
          ? 'bg-indigo-600 border-indigo-100 text-white' 
          : 'bg-white border-slate-200 text-slate-400'
      }`}>
        {isCompleted ? <Check className="w-6 h-6" /> : icon}
      </div>
      <span className={`text-sm font-medium ${isActive ? 'text-indigo-900' : 'text-slate-500'}`}>
        {title}
      </span>
    </div>
  );
}

function DataField({ label, value, dir = 'rtl', className = '', valueClass = 'text-slate-900' }: { label: string; value: string; dir?: 'rtl' | 'ltr'; className?: string; valueClass?: string }) {
  return (
    <div className={`bg-slate-50 p-3 rounded-lg border border-slate-100 ${className}`}>
      <div className="text-xs text-slate-500 mb-1">{label}</div>
      <div className={`font-medium ${valueClass}`} dir={dir}>
        {value || <span className="text-slate-400 italic">غير متوفر</span>}
      </div>
    </div>
  );
}

function StatusRow({ label, status, score, desc }: { label: string; status: boolean; score?: number; desc: string }) {
  return (
    <div className="bg-slate-50 p-4 rounded-xl border border-slate-100 flex items-start gap-4">
      <div className={`mt-1 shrink-0 ${status ? 'text-emerald-500' : 'text-red-500'}`}>
        {status ? <CheckCircle className="w-6 h-6" /> : <AlertCircle className="w-6 h-6" />}
      </div>
      <div className="flex-1">
        <div className="flex items-center justify-between">
          <h4 className="font-semibold text-slate-900">{label}</h4>
          {score !== undefined && (
            <span className={`text-sm font-bold ${status ? 'text-emerald-600' : 'text-red-600'}`}>
              {score}%
            </span>
          )}
        </div>
        <p className="text-sm text-slate-500 mt-1">{desc}</p>
      </div>
    </div>
  );
}
