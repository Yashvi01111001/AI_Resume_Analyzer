import React from 'react'
import { stripBullet, type EvidenceResult } from "~/lib/evidence";

// The proof behind the score: every JD requirement is either matched
// with the exact resume line quoted, or named as missing with honest
// fix-it feedback. The AI score above is an estimate; this decides.

const fmt = (n: number) => Number.isInteger(n) ? String(n) : n.toFixed(1);

const Evidence: React.FC<{ evidence: EvidenceResult }> = ({ evidence }) => {
    const b = evidence.breakdown;

    return (
        <div className="bg-white rounded-2xl shadow-md w-full p-6">
            <h2 className="text-2xl font-bold mb-2">
                Evidence Score - {fmt(b.totalPoints)}/100
            </h2>
            <p className="text-gray-600 mb-6">
                No score without proof. Every point below traces to a line
                quoted from your resume — matched requirements show the
                exact line, missing ones say what to fix. This is a
                deterministic evidence check, not AI judgement: it can
                miss synonyms or context, so treat it as an audit you
                can verify, not a verdict.
            </p>

            <p className="text-sm text-gray-500 mb-4">
                Score = 70 × matched/requirements + 20 × quantified
                bullets/bullets + max(0, 10 − 2 × vague-claim lines)
            </p>

            {/* Where every point came from */}
            <div className="space-y-2 mb-6 text-gray-700">
                <p>
                    <strong>{fmt(b.requirementPoints)}/{b.requirementMax}</strong> requirement
                    evidence — {evidence.matched.length} of {evidence.requirements.length} job
                    requirements have a quoted resume line below
                </p>
                <p>
                    <strong>{fmt(b.impactPoints)}/{b.impactMax}</strong> quantified
                    impact — {evidence.quantifiedBullets.length} of {evidence.bullets.length} bullets
                    contain a number
                </p>
                <p>
                    <strong>{fmt(b.specificityPoints)}/{b.specificityMax}</strong> specificity —
                    starts at {b.specificityMax}, -2 per vague-claim line
                    ({evidence.vagueFlags.length} found)
                </p>
            </div>

            {/* Matched: quoted proof */}
            {evidence.matched.length > 0 && (
                <div className="mb-6">
                    <h3 className="text-xl font-semibold mb-3">Matched — with proof</h3>
                    <div className="space-y-3">
                        {evidence.matched.map((req) => (
                            <div key={req.name} className="flex items-start gap-3">
                                <img src="/icons/check.svg" alt="Matched" className="w-5 h-5 mt-1" />
                                <p className="text-gray-700">
                                    <strong className="text-green-700">{req.name}</strong>
                                    {" — "}
                                    <span className="italic">“{stripBullet(req.evidence ?? "")}”</span>
                                </p>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Missing: named gaps, no invented experience */}
            {evidence.missing.length > 0 && (
                <div className="mb-6">
                    <h3 className="text-xl font-semibold mb-3">Missing — no evidence found in your resume</h3>
                    <p className="text-gray-600 mb-3">This does not mean you lack these skills — only that no resume line proves them yet.</p>
                    <div className="space-y-3">
                        {evidence.missing.map((req) => (
                            <div key={req.name} className="flex items-start gap-3">
                                <img src="/icons/warning.svg" alt="Missing" className="w-5 h-5 mt-1" />
                                <p className="text-gray-700">
                                    <strong className="text-amber-700">{req.name}</strong>
                                    {" — no evidence line in your resume. If it is true, add a bullet "}
                                    {"that names it with scale or result. Do not invent experience."}
                                </p>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Specific next fixes */}
            {evidence.feedback.length > 0 && (
                <div>
                    <h3 className="text-xl font-semibold mb-3">Specific next fixes</h3>
                    <ol className="list-decimal pl-6 space-y-2 text-gray-700">
                        {evidence.feedback.map((fix, index) => (
                            <li key={index}>{fix}</li>
                        ))}
                    </ol>
                </div>
            )}
        </div>
    )
}

export default Evidence
