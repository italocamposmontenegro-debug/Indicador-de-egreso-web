import assert from 'node:assert/strict';
import test from 'node:test';
/**
 * Unit Tests for Exit Indicator Calculations - UPDATED (Jan 2026)
 * Run: node test-calculations.js
 */

import {
    calculateApprovalRate,
    calculatePerformance,
    calculatePermanence,
    calculateRepetition,
    calculateCriticality,
    calculateRelevance,
    calculateExitIndicatorWithAudit
} from './src/utils/calculators.js';

// Test data - Student with 2 years of study
const student12345678 = [
    { codigoAsignatura: "KIN101", nota: 5.5, semestre: 1, anio: 2022, oportunidad: 1, enMalla: true, semestreCurricular: 1 },
    { codigoAsignatura: "KIN102", nota: 6.0, semestre: 1, anio: 2022, oportunidad: 1, enMalla: true, semestreCurricular: 1 },
    { codigoAsignatura: "KIN103", nota: 4.5, semestre: 1, anio: 2022, oportunidad: 1, enMalla: true, semestreCurricular: 1 },
    { codigoAsignatura: "KIN104", nota: 3.5, semestre: 1, anio: 2022, oportunidad: 1, enMalla: true, semestreCurricular: 1 }, // Failed first
    { codigoAsignatura: "KIN104", nota: 4.2, semestre: 1, anio: 2023, oportunidad: 2, enMalla: true, semestreCurricular: 1 }, // Passed second
    { codigoAsignatura: "KIN201", nota: 5.8, semestre: 2, anio: 2022, oportunidad: 1, enMalla: true, semestreCurricular: 2 },
    { codigoAsignatura: "KIN202", nota: 6.2, semestre: 2, anio: 2022, oportunidad: 1, enMalla: true, semestreCurricular: 2 },
    { codigoAsignatura: "KIN203", nota: 5.0, semestre: 2, anio: 2022, oportunidad: 1, enMalla: true, semestreCurricular: 2 },
    { codigoAsignatura: "KIN301", nota: 5.5, semestre: 3, anio: 2023, oportunidad: 1, enMalla: true, semestreCurricular: 3 },
    { codigoAsignatura: "KIN302", nota: 4.8, semestre: 3, anio: 2023, oportunidad: 1, enMalla: true, semestreCurricular: 3 }
];

// Test data - Student with 3 years, multiple repetitions
const student98765432 = [
    { codigoAsignatura: "KIN101", nota: 4.0, semestre: 1, anio: 2021, oportunidad: 1, enMalla: true, semestreCurricular: 1 },
    { codigoAsignatura: "KIN102", nota: 3.8, semestre: 1, anio: 2021, oportunidad: 1, enMalla: true, semestreCurricular: 1 }, // Failed
    { codigoAsignatura: "KIN102", nota: 4.2, semestre: 1, anio: 2022, oportunidad: 2, enMalla: true, semestreCurricular: 1 }, // Passed
    { codigoAsignatura: "KIN103", nota: 3.5, semestre: 1, anio: 2021, oportunidad: 1, enMalla: true, semestreCurricular: 1 }, // Failed
    { codigoAsignatura: "KIN103", nota: 3.2, semestre: 1, anio: 2022, oportunidad: 2, enMalla: true, semestreCurricular: 1 }, // Failed again
    { codigoAsignatura: "KIN103", nota: 4.1, semestre: 1, anio: 2023, oportunidad: 3, enMalla: true, semestreCurricular: 1 }, // Passed
    { codigoAsignatura: "KIN201", nota: 4.5, semestre: 2, anio: 2022, oportunidad: 1, enMalla: true, semestreCurricular: 2 },
    { codigoAsignatura: "KIN202", nota: 4.0, semestre: 2, anio: 2022, oportunidad: 1, enMalla: true, semestreCurricular: 2 } // 8 rows total
];

// Mock Criticality Data
const criticalityData = [
    { codigo: "KIN101", criticidad: "muy alta", Porcentaje_4: 35 }, // Score 5
    { codigo: "KIN102", criticidad: "muy alta" }, // Score 5
    { codigo: "KIN103", criticidad: "alta" }, // Score 5
    { codigo: "KIN104", criticidad: "media" }, // Score 3
    { codigo: "KIN201", criticidad: "muy alta" }, // Score 5
    { codigo: "KIN202", criticidad: "muy alta" }, // Score 5
    { codigo: "KIN203", criticidad: "alta" }, // Score 5
    { codigo: "KIN301", criticidad: "muy alta" }, // Score 5
    { codigo: "KIN302", criticidad: "alta" } // Score 5
];

// Mock Curriculum Data
const curriculumData = { semestres_totales: 10, semestres: [] };

test('Ejemplos históricos de aprobación, rendimiento, repetición, criticidad y avance', () => {
    assert.equal(calculateApprovalRate(student12345678), 0.9);
    assert.equal(calculateApprovalRate(student98765432), 0.625);
    assert.ok(Math.abs(calculatePerformance(student12345678) - 5.1 / 7) < 1e-12);
    assert.equal(calculateRepetition(student12345678), 0.9);
    assert.equal(calculateRepetition(student98765432), 0.625);
    assert.equal(calculateCriticality(student12345678, criticalityData), 43 / 45);
    assert.equal(calculateRelevance(student12345678, curriculumData), 0.3);
});

test('Permanencia respeta los períodos ordinarios y penaliza solo el retraso sobre cinco años', () => {
    // El primer ejemplo de la suite anterior ponía un 3 en el semestre calendario.
    assert.equal(calculatePermanence(student12345678), null);
    assert.equal(calculatePermanence(student98765432), 1);
    assert.equal(calculatePermanence([
        { ...student12345678[0], anio: 2018, semestre: 1 },
        { ...student12345678[1], anio: 2023, semestre: 2 }
    ]), 0.8);
});

test('La ciudad declarada en perfiles antiguos no activa el componente demográfico', () => {
    const result = calculateExitIndicatorWithAudit(student98765432, criticalityData, curriculumData,
        { genero: 'Mujer', ciudad: 'Viña', tipoColegio: 'Municipal' });
    assert.equal(result.components.demographic.value, null);
    assert.equal(result.totalScore, null);
    assert.equal(result.audit.approvalRate.rate, 0.625);
    assert.equal(result.audit.repetition.value, 0.625);
});
